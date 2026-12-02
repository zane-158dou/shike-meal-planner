import Image from 'next/image';
import type { Recipe } from '@/lib/meal-engine';

/** The library passes only canonical recipes; never construct URLs from imported data. */
export function FoodArt({recipe}: {recipe: Recipe}) {
  return <Image className="food-art" src={`/recipe-images/${recipe.id}.webp`} width={680} height={400} alt="" unoptimized loading="lazy" />;
}
