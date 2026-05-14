"""
Product Service — catalog management, stock, category browsing.
"""
import uuid
from datetime import datetime
from decimal import Decimal

from fastapi import Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import Column, String, Numeric, Integer, DateTime, select, text
from sqlalchemy.ext.asyncio import AsyncSession

import sys
sys.path.insert(0, "/app")
from backend.services._shared import Base, create_app, get_db, get_redis

app = create_app("product-service", "Product Service")


# ── ORM ────────────────────────────────────────────────────────────────────────
class Product(Base):
    __tablename__ = "products"
    id          = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    name        = Column(String, nullable=False)
    description = Column(String)
    price       = Column(Numeric(12, 2), nullable=False)
    category    = Column(String, nullable=False, default="general")
    stock       = Column(Integer, nullable=False, default=0)
    created_at  = Column(DateTime, default=datetime.utcnow)


# ── Schemas ───────────────────────────────────────────────────────────────────
class ProductResponse(BaseModel):
    id:          str
    name:        str
    description: str | None
    price:       float
    category:    str
    stock:       int


class CreateProductRequest(BaseModel):
    name:        str
    description: str | None = None
    price:       float
    category:    str = "general"
    stock:       int = 0


# ── Routes ────────────────────────────────────────────────────────────────────
@app.get("/", response_model=list[ProductResponse])
async def list_products(
    category: str | None = Query(None),
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
):
    cache_key = f"products:{category}:{page}:{size}"
    if redis:
        cached = await redis.get(cache_key)
        if cached:
            import json
            return json.loads(cached)

    stmt = select(Product).offset((page - 1) * size).limit(size)
    if category:
        stmt = stmt.where(Product.category == category)

    result = await db.execute(stmt)
    products = result.scalars().all()
    data = [ProductResponse(
        id=p.id, name=p.name, description=p.description,
        price=float(p.price), category=p.category, stock=p.stock
    ) for p in products]

    if redis:
        import json
        await redis.setex(cache_key, 60, json.dumps([d.model_dump() for d in data]))
    return data


@app.get("/{product_id}", response_model=ProductResponse)
async def get_product(
    product_id: str,
    db: AsyncSession = Depends(get_db),
    redis=Depends(get_redis),
):
    if redis:
        cached = await redis.get(f"product:{product_id}")
        if cached:
            import json
            return ProductResponse(**json.loads(cached))

    result = await db.execute(select(Product).where(Product.id == product_id))
    p = result.scalars().first()
    if not p:
        raise HTTPException(status_code=404, detail="Product not found")

    resp = ProductResponse(id=p.id, name=p.name, description=p.description,
                           price=float(p.price), category=p.category, stock=p.stock)
    if redis:
        import json
        await redis.setex(f"product:{product_id}", 120, json.dumps(resp.model_dump()))
    return resp


@app.post("/", response_model=ProductResponse, status_code=201)
async def create_product(req: CreateProductRequest, db: AsyncSession = Depends(get_db)):
    product = Product(
        id=str(uuid.uuid4()),
        name=req.name,
        description=req.description,
        price=req.price,
        category=req.category,
        stock=req.stock,
    )
    db.add(product)
    await db.commit()
    await db.refresh(product)
    return ProductResponse(id=product.id, name=product.name, description=product.description,
                           price=float(product.price), category=product.category, stock=product.stock)


@app.get("/search/")
async def search_products(
    q: str = Query(..., min_length=1),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(Product).where(Product.name.ilike(f"%{q}%")).limit(20)
    )
    products = result.scalars().all()
    return [{"id": p.id, "name": p.name, "price": float(p.price), "category": p.category}
            for p in products]
