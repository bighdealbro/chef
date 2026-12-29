    from pathlib import Path
from typing import Literal
from langchain.tools import tool
from .media import encode_image_blocks
from .schemas import MacroCheckInput, RecipeIngredient, RecipeInput


@tool
def load_local_food_photo(file_path: str) -> list[dict]:
    """Load a local fridge, pantry, or nutrition-label photo for visual inspection."""
    return encode_image_blocks(file_path, f"Loaded photo: {Path(file_path).name}")


@tool(args_schema=MacroCheckInput)
def validate_meal_macros(
    calories: int, protein_g: float, carbs_g: float, fat_g: float
) -> dict:
    """Check whether single-serving macro targets add up and fit a realistic portion."""
    macro_kcal = round(protein_g * 4 + carbs_g * 4 + fat_g * 9)
    total_grams = protein_g + carbs_g + fat_g
    realistic = (
        250 <= calories <= 1100
        and abs(macro_kcal - calories) <= calories * 0.15
        and total_grams <= 350
    )
    return {
        "realistic": realistic,
        "calories_from_macros": macro_kcal,
        "suggested_range_per_serving": {
            "calories": [400, 650],
            "protein_g": [25, 45],
            "carbs_g": [35, 65],
            "fat_g": [12, 24],
        },
    }


@tool(args_schema=RecipeInput)
def generate_recipe(
    title: str,
    servings: int,
    style: Literal["classic", "healthy"],
    ingredients: list[RecipeIngredient],
    steps: list[str],
    protein_g_per_serving: float,
    carbs_g_per_serving: float,
    fat_g_per_serving: float,
    plating_note: str,
) -> dict:
    """Format a validated recipe card and compute exact 4/4/9 calories per serving."""
    computed_kcal = round(
        protein_g_per_serving * 4
        + carbs_g_per_serving * 4
        + fat_g_per_serving * 9
    )
    ingredient_lines = [
        f"- {item.amount_g_or_unit} {item.name}" for item in ingredients
    ]
    step_lines = [f"{idx}. {step}" for idx, step in enumerate(steps, start=1)]
    markdown = "\n".join(
        [
            f"## {title} ({style.title()}, {servings} serving(s))",
            (
                f"**Per serving:** {computed_kcal} kcal | "
                f"Protein: {protein_g_per_serving:g} g | "
                f"Carbs: {carbs_g_per_serving:g} g | "
                f"Fat: {fat_g_per_serving:g} g"
            ),
            "",
            "### Ingredients",
            *ingredient_lines,
            "",
            "### Method",
            *step_lines,
            "",
            f"**Plating:** {plating_note}",
        ]
    )
    return {
        "title": title,
        "style": style,
        "servings": servings,
        "calories_per_serving": computed_kcal,
        "recipe_markdown": markdown,
    }