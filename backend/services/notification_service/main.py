"""
Notification Service — email/SMS/push notification queuing and delivery.
"""
import uuid
from datetime import datetime

from fastapi import Depends, HTTPException, BackgroundTasks
from pydantic import BaseModel
from sqlalchemy import Column, String, DateTime, select
from sqlalchemy.ext.asyncio import AsyncSession

import sys
sys.path.insert(0, "/app")
from backend.services._shared import Base, create_app, get_db, get_redis

app = create_app("notification-service", "Notification Service")


# ── ORM ────────────────────────────────────────────────────────────────────────
class Notification(Base):
    __tablename__ = "notifications"
    id         = Column(String, primary_key=True)
    user_id    = Column(String, nullable=False)
    channel    = Column(String, default="email")
    subject    = Column(String)
    body       = Column(String, nullable=False)
    status     = Column(String, default="queued")
    created_at = Column(DateTime, default=datetime.utcnow)


# ── Schemas ───────────────────────────────────────────────────────────────────
class SendRequest(BaseModel):
    user_id: str
    channel: str = "email"
    subject: str | None = None
    body:    str


class NotificationResponse(BaseModel):
    id:         str
    user_id:    str
    channel:    str
    subject:    str | None
    body:       str
    status:     str
    created_at: str


# ── Background delivery simulation ───────────────────────────────────────────
async def _deliver(notification_id: str, db_url: str) -> None:
    """Simulate async delivery — in production this would call an SMTP/SMS/push provider."""
    from sqlalchemy.ext.asyncio import create_async_engine, async_sessionmaker, AsyncSession
    _engine = create_async_engine(db_url, echo=False)
    _session = async_sessionmaker(_engine, class_=AsyncSession, expire_on_commit=False)
    async with _session() as session:
        result = await session.execute(select(Notification).where(Notification.id == notification_id))
        notif = result.scalars().first()
        if notif:
            notif.status = "sent"
            await session.commit()
    await _engine.dispose()


# ── Routes ────────────────────────────────────────────────────────────────────
@app.post("/send", response_model=NotificationResponse, status_code=201)
async def send_notification(
    req: SendRequest,
    background_tasks: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    import os
    db_url = os.getenv("DATABASE_URL", "postgresql+asyncpg://platform:platform@postgres:5432/infra_platform")
    if db_url.startswith("postgresql://"):
        db_url = db_url.replace("postgresql://", "postgresql+asyncpg://", 1)

    notif = Notification(
        id=str(uuid.uuid4()),
        user_id=req.user_id,
        channel=req.channel,
        subject=req.subject,
        body=req.body,
        status="queued",
    )
    db.add(notif)
    await db.commit()
    await db.refresh(notif)

    background_tasks.add_task(_deliver, notif.id, db_url)

    return NotificationResponse(
        id=notif.id, user_id=notif.user_id, channel=notif.channel,
        subject=notif.subject, body=notif.body, status=notif.status,
        created_at=str(notif.created_at),
    )


@app.get("/{notification_id}", response_model=NotificationResponse)
async def get_notification(notification_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Notification).where(Notification.id == notification_id))
    n = result.scalars().first()
    if not n:
        raise HTTPException(status_code=404, detail="Notification not found")
    return NotificationResponse(
        id=n.id, user_id=n.user_id, channel=n.channel,
        subject=n.subject, body=n.body, status=n.status,
        created_at=str(n.created_at),
    )


@app.get("/user/{user_id}", response_model=list[NotificationResponse])
async def get_user_notifications(
    user_id: str,
    db: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
):
    result = await db.execute(
        select(Notification)
        .where(Notification.user_id == user_id)
        .order_by(Notification.created_at.desc())
        .limit(50)
    )
    notifications = result.scalars().all()
    return [NotificationResponse(
        id=n.id, user_id=n.user_id, channel=n.channel,
        subject=n.subject, body=n.body, status=n.status,
        created_at=str(n.created_at),
    ) for n in notifications]
