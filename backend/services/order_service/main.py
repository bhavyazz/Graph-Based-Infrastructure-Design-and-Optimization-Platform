"""
Order Service — cart, checkout, order history.
"""
import uuid
from datetime import datetime

from fastapi import Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import Column, String, Numeric, Integer, DateTime, ForeignKey, select
from sqlalchemy.ext.asyncio import AsyncSession

import sys
sys.path.insert(0, "/app")
from backend.services._shared import Base, create_app, get_db, get_redis

app = create_app("order-service", "Order Service")


# ── ORM ────────────────────────────────────────────────────────────────────────
class Order(Base):
    __tablename__ = "orders"
    id         = Column(String, primary_key=True)
    user_id    = Column(String, nullable=False)
    status     = Column(String, default="pending")
    total      = Column(Numeric(12, 2), default=0)
    created_at = Column(DateTime, default=datetime.utcnow)


class OrderItem(Base):
    __tablename__ = "order_items"
    id         = Column(String, primary_key=True)
    order_id   = Column(String, ForeignKey("orders.id"), nullable=False)
    product_id = Column(String, nullable=False)
    quantity   = Column(Integer, nullable=False)
    unit_price = Column(Numeric(12, 2), nullable=False)


# ── Schemas ───────────────────────────────────────────────────────────────────
class OrderItemIn(BaseModel):
    product_id: str
    quantity:   int
    unit_price: float


class CreateOrderRequest(BaseModel):
    user_id: str
    items:   list[OrderItemIn]


class OrderResponse(BaseModel):
    id:         str
    user_id:    str
    status:     str
    total:      float
    created_at: str


# ── Routes ────────────────────────────────────────────────────────────────────
@app.post("/", response_model=OrderResponse, status_code=201)
async def create_order(req: CreateOrderRequest, db: AsyncSession = Depends(get_db)):
    order_id = str(uuid.uuid4())
    total = sum(i.quantity * i.unit_price for i in req.items)

    order = Order(id=order_id, user_id=req.user_id, status="pending", total=total)
    db.add(order)

    for item in req.items:
        db.add(OrderItem(
            id=str(uuid.uuid4()),
            order_id=order_id,
            product_id=item.product_id,
            quantity=item.quantity,
            unit_price=item.unit_price,
        ))

    await db.commit()
    await db.refresh(order)
    return OrderResponse(id=order.id, user_id=order.user_id, status=order.status,
                         total=float(order.total), created_at=str(order.created_at))


@app.get("/{order_id}", response_model=OrderResponse)
async def get_order(
    order_id: str,
    db: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
):
    if redis:
        cached = await redis.get(f"order:{order_id}")
        if cached:
            import json
            return OrderResponse(**json.loads(cached))

    result = await db.execute(select(Order).where(Order.id == order_id))
    order = result.scalars().first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    resp = OrderResponse(id=order.id, user_id=order.user_id, status=order.status,
                         total=float(order.total), created_at=str(order.created_at))
    if redis:
        import json
        await redis.setex(f"order:{order_id}", 60, json.dumps(resp.model_dump()))
    return resp


@app.get("/user/{user_id}", response_model=list[OrderResponse])
async def get_user_orders(user_id: str, db: AsyncSession = Depends(get_db)):
    result = await db.execute(
        select(Order).where(Order.user_id == user_id).order_by(Order.created_at.desc()).limit(50)
    )
    orders = result.scalars().all()
    return [OrderResponse(id=o.id, user_id=o.user_id, status=o.status,
                          total=float(o.total), created_at=str(o.created_at))
            for o in orders]


@app.patch("/{order_id}/status")
async def update_status(order_id: str, status: str, db: AsyncSession = Depends(get_db)):
    valid = {"pending", "paid", "shipped", "delivered", "cancelled"}
    if status not in valid:
        raise HTTPException(status_code=400, detail=f"Invalid status. Must be one of {valid}")

    result = await db.execute(select(Order).where(Order.id == order_id))
    order = result.scalars().first()
    if not order:
        raise HTTPException(status_code=404, detail="Order not found")

    order.status = status
    await db.commit()
    return {"id": order_id, "status": status}
