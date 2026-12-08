"""AI CAI 助秘（電腦版）：用學員或單位的 Claude API 金鑰呼叫 Claude。

提示詞（講解、提示、出題的規則）都在網頁的 js/ai.js，和線上版共用；電腦版只是代為呼叫，
金鑰存在資料庫，不會送到畫面上。
"""
import json

import anthropic

DEFAULT_MODEL = "claude-opus-5-5"
FALLBACK_BETA = "server-side-fallback-2026-07-01"


class AIError(Exception):
    pass


def call(key, model, req):
    """req：{system, messages, max_tokens, effort, schema}（由畫面組好）→ {text, model, usage}"""
    if not key:
        raise AIError("還沒有設定 Claude API 金鑰：請到「系統 → AI 助秘設定」填入自己的金鑰，或請老師設定單位共用金鑰。")
    model = model or DEFAULT_MODEL
    effort = req.get("effort") if req.get("effort") in ("low", "medium", "high") else "low"
    kw = dict(model=model, max_tokens=max(256, min(16000, int(req.get("max_tokens") or 4000))),
              system=str(req.get("system") or "")[:60000], messages=_messages(req.get("messages")),
              output_config={"effort": effort})
    if req.get("schema"):
        kw["output_config"]["format"] = {"type": "json_schema", "schema": req["schema"]}
    client = anthropic.Anthropic(api_key=key, timeout=120.0, max_retries=2)
    try:
        if model in ("claude-opus-5-5", "claude-sonnet-5-5", "claude-fable-5-2"):
            r = client.beta.messages.create(betas=[FALLBACK_BETA], fallbacks="default", **kw)
        else:
            r = client.messages.create(**kw)
    except anthropic.AuthenticationError:
        raise AIError("Claude API 金鑰不正確或已失效，請到「系統 → AI 助秘設定」重新填寫。")
    except anthropic.PermissionDeniedError:
        raise AIError("這把金鑰沒有使用此模型的權限，請換一把金鑰或改用其他模型。")
    except anthropic.NotFoundError:
        raise AIError("找不到模型 %s，請到「系統 → AI 助秘設定」改成其他模型。" % model)
    except anthropic.RateLimitError:
        raise AIError("AI 使用量暫時到上限了，請稍等一下再問。")
    except anthropic.BadRequestError as e:
        msg = str(getattr(e, "message", e))
        if "credit" in msg.lower() or "billing" in msg.lower():
            raise AIError("Claude API 帳戶的額度不足，請到 Claude Console 儲值。")
        raise AIError("AI 請求格式錯誤：%s" % msg[:300])
    except anthropic.APIConnectionError:
        raise AIError("連不上 AI 服務，請確認網路。")
    except anthropic.APIStatusError as e:
        raise AIError("AI 服務暫時有問題（%s），請稍後再試。" % e.status_code)
    if r.stop_reason == "refusal":
        raise AIError("AI 助秘無法回答這個問題，換個方式問問看。")
    text = "".join(b.text for b in r.content if getattr(b, "type", "") == "text")
    if req.get("schema"):
        try:
            json.loads(text)
        except ValueError:
            raise AIError("AI 回傳的題目格式不完整，請再試一次。")
    return {"text": text, "model": r.model,
            "usage": {"in": r.usage.input_tokens, "out": r.usage.output_tokens}}


def _messages(ms):
    out = []
    for m in ms or []:
        role = m.get("role")
        if role in ("user", "assistant") and str(m.get("content") or "").strip():
            out.append({"role": role, "content": str(m["content"])[:30000]})
    while out and out[0]["role"] != "user":
        out.pop(0)
    if not out:
        raise AIError("沒有要問的內容")
    return out
