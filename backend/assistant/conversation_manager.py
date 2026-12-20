from __future__ import annotations

from dataclasses import dataclass, field
from typing import Dict, List, Optional


@dataclass
class ConversationState:
    session_id: str
    last_intent: Optional[str] = None
    last_metric: Optional[str] = None
    last_lang: str = "en"
    turns: List[Dict[str, str]] = field(default_factory=list)

    def record_turn(self, user_text: str, assistant_text: str, intent: str, metric: Optional[str], lang: str) -> None:
        self.last_intent = intent
        if metric:
            self.last_metric = metric
        self.last_lang = lang
        self.turns.append({"user": user_text, "assistant": assistant_text, "intent": intent})
        if len(self.turns) > 12:
            self.turns = self.turns[-12:]


class ConversationManager:
    """In-memory per-session conversation context manager for follow-up understanding."""

    def __init__(self) -> None:
        self._sessions: Dict[str, ConversationState] = {}

    def get(self, session_id: str) -> ConversationState:
        if session_id not in self._sessions:
            self._sessions[session_id] = ConversationState(session_id=session_id)
        return self._sessions[session_id]
