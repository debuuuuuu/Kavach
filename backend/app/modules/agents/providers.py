"""Model adapters return untrusted JSON; the runtime validates every response."""
import json
from typing import Protocol

import httpx

from app.core.config import Settings


class ModelProvider(Protocol):
    async def generate(self, model: str, instructions: str, prompt: str,
                       schema: dict, timeout: int) -> tuple[dict, int, int]: ...


class GeminiProvider:
    def __init__(self, key: str):
        self.key = key

    async def generate(self, model, instructions, prompt, schema, timeout):
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(
                f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
                headers={"x-goog-api-key": self.key},
                json={"systemInstruction": {"parts": [{"text": instructions}]},
                      "contents": [{"parts": [{"text": prompt}]}],
                      "generationConfig": {"responseMimeType": "application/json",
                                           "responseJsonSchema": schema}},
            )
            response.raise_for_status()
            data = response.json()
        content = data["candidates"][0]["content"]["parts"][0]["text"]
        usage = data.get("usageMetadata", {})
        return json.loads(content), usage.get("promptTokenCount", 0), usage.get("candidatesTokenCount", 0)


class GroqProvider:
    def __init__(self, key: str):
        self.key = key

    async def generate(self, model, instructions, prompt, schema, timeout):
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={"Authorization": f"Bearer {self.key}"},
                json={"model": model,
                      "messages": [{"role": "system", "content": instructions},
                                   {"role": "user", "content": prompt}],
                      "response_format": {"type": "json_object"}},
            )
            response.raise_for_status()
            data = response.json()
        usage = data.get("usage", {})
        return json.loads(data["choices"][0]["message"]["content"]), usage.get("prompt_tokens", 0), usage.get("completion_tokens", 0)


def provider_for(settings: Settings, provider: str) -> ModelProvider:
    if provider == "gemini" and settings.gemini_api_key:
        return GeminiProvider(settings.gemini_api_key.get_secret_value())
    if provider == "groq" and settings.groq_api_key:
        return GroqProvider(settings.groq_api_key.get_secret_value())
    raise RuntimeError("MODEL_PROVIDER_UNAVAILABLE")
