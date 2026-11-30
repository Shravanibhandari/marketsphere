from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="MarketSphere Recommendations")

# Synthetic "customers also bought" affinity (deterministic, explainable)
AFFINITY = {
    "fashion": ["fitness", "home"], "electronics": ["home", "fitness"],
    "home": ["grocery", "electronics"], "grocery": ["home", "fashion"],
    "fitness": ["fashion", "electronics"],
}

class Rec(BaseModel):
    categories: list[str]
    reason: str

@app.get("/health")
def health():
    return {"ok": True}

@app.get("/recommend", response_model=Rec)
def recommend(category: str = ""):
    if category in AFFINITY:
        return Rec(categories=AFFINITY[category], reason=f"Shoppers who browse {category} also buy these")
    return Rec(categories=["electronics", "home"], reason="Trending now (no browsing history yet)")
