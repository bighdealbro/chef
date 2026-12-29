from typing import Literal
from pydantic import BaseModel, Field


class MacroCheckInput(BaseModel):
    calories: int = Field(gt=0, description="Target calories for one serving")
    protein_g: float = Field(ge=0, description="Target protein in grams")
    carbs_g: float = Field(ge=0, description="Target carbs in grams")
    fat_g: float = Field(ge=0, description="Target fat in grams")


class RecipeIngredient(BaseModel):
    name: str = Field(description="Ingredient name")
    amount_g_or_unit: str = Field(
        description="Exact quantity, e.g. '180 g' or '1 tbsp'"
    )


class RecipeInput(BaseModel):
    title: str = Field(description="Dish title")
    servings: int = Field(default=1, ge=1, le=12, description="Number of servings")
    style: Literal["classic", "healthy"] = Field(
        default="classic", description="Whether the dish is tuned to macro targets"
    )
    ingredients: list[RecipeIngredient] = Field(
        min_length=1, description="Exact ingredients and amounts for total servings"
    )
    steps: list[str] = Field(
        min_length=1, description="Ordered cooking steps with heat and timing cues"
    )
    protein_g_per_serving: float = Field(ge=0)
    carbs_g_per_serving: float = Field(ge=0)
    fat_g_per_serving: float = Field(ge=0)
    plating_note: str = Field(
        description="Short Michelin-style finishing and plating tip"
    )