"""
Payment Service — payment processing and status tracking.
"""
import uuid
from datetime import datetime
from random import random

from fastapi import Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import Column, String, Numeric, DateTime, select
from sqlalchemy.ext.asyncio import AsyncSession

import sys
sys.path.insert(0, "/app")
from backend.services._shared import Base, create_app, get_db, get_redis

app = create_app("payment-service", "Payment Service")


# ── ORM ────────────────────────────────────────────────────────────────────────
class Payment(Base):
    __tablename__ = "payments"
    id           = Column(String, primary_key=True)
    order_id     = Column(String, nullable=False)
    amount       = Column(Numeric(12, 2), nullable=False)
    status       = Column(String, default="pending")
    provider     = Column(String, default="stripe")
    provider_ref = Column(String)
    created_at   = Column(DateTime, default=datetime.utcnow)


# ── Schemas ───────────────────────────────────────────────────────────────────
class ProcessRequest(BaseModel):
    order_id: str
    amount:   float
    provider: str = "stripe"
    card_token: str | None = None


class PaymentResponse(BaseModel):
    id:           str
    order_id:     str
    amount:       float
    status:       str
    provider:     str
    provider_ref: str | None
    created_at:   str


# ── Routes ────────────────────────────────────────────────────────────────────
@app.post("/process", response_model=PaymentResponse, status_code=201)
async def process_payment(req: ProcessRequest, db: AsyncSession = Depends(get_db)):
    # Simulate payment provider call (95% success rate)
    success = random() > 0.05
    status = "completed" if success else "failed"
    provider_ref = f"{req.provider}-{uuid.uuid4().hex[:12]}" if success else None

    payment = Payment(
        id=str(uuid.uuid4()),
        order_id=req.order_id,
        amount=req.amount,
        status=status,
        provider=req.provider,
        provider_ref=provider_ref,
    )
    db.add(payment)
    await db.commit()
    await db.refresh(payment)

    return PaymentResponse(
        id=payment.id, order_id=payment.order_id, amount=float(payment.amount),
        status=payment.status, provider=payment.provider,
        provider_ref=payment.provider_ref, created_at=str(payment.created_at),
    )


@app.get("/{payment_id}", response_model=PaymentResponse)
async def get_payment(
    payment_id: str,
    db: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
):
    if redis:
        cached = await redis.get(f"payment:{payment_id}")
        if cached:
            import json
            return PaymentResponse(**json.loads(cached))

    result = await db.execute(select(Payment).where(Payment.id == payment_id))
    p = result.scalars().first()
    if not p:
        raise HTTPException(status_code=404, detail="Payment not found")

    resp = PaymentResponse(
        id=p.id, order_id=p.order_id, amount=float(p.amount),
        status=p.status, provider=p.provider,
        provider_ref=p.provider_ref, created_at=str(p.created_at),
    )
    if redis:
        import json
        await redis.setex(f"payment:{payment_id}", 120, json.dumps(resp.model_dump()))
    return resp


@app.get("/order/{order_id}", response_model=list[PaymentResponse])
async def get_payments_for_order(order_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Payment).where(Payment.order_id == order_id))
    payments = result.scalars().all()
    return [PaymentResponse(
        id=p.id, order_id=p.order_id, amount=float(p.amount),
        status=p.status, provider=p.provider,
        provider_ref=p.provider_ref, created_at=str(p.created_at),
    ) for p in payments]


@app.post("/{payment_id}/refund")
async def refund_payment(payment_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(select(Payment).where(Payment.id == payment_id))
    p = result.scalars().first()
    if not p:
        raise HTTPException(status_code=404, detail="Payment not found")
    if p.status != "completed":
        raise HTTPException(status_code=400, detail="Only completed payments can be refunded")
    p.status = "refunded"
    await db.commit()
    return {"id": payment_id, "status": "refunded"}
