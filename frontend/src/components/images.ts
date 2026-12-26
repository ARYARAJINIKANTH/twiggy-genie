/* Food photography pool (Unsplash). Dataset image_url wins when present;
   otherwise a deterministic cuisine-based photo keeps cards appetising. */

const POOL: Record<string, string[]> = {
  'North Indian': [
    'https://images.unsplash.com/photo-1585937421612-70a008356fbe?q=80&w=720&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1631452180519-c014fe946bc7?q=80&w=720&auto=format&fit=crop',
  ],
  'South Indian': [
    'https://images.unsplash.com/photo-1630383249896-424e482df921?q=80&w=720&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1589301760014-d929f3979dbc?q=80&w=720&auto=format&fit=crop',
  ],
  Chinese: [
    'https://images.unsplash.com/photo-1585032226651-759b368d7246?q=80&w=720&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1525755662778-989d0524087e?q=80&w=720&auto=format&fit=crop',
  ],
  Biryani: [
    'https://images.unsplash.com/photo-1563379091339-03b21ab4a4f8?q=80&w=720&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1606491956689-2ea866880c84?q=80&w=720&auto=format&fit=crop',
  ],
  Pizza: [
    'https://images.unsplash.com/photo-1565299624946-b28f40a0ae38?q=80&w=720&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1513104890138-7c749659a591?q=80&w=720&auto=format&fit=crop',
  ],
  Burger: [
    'https://images.unsplash.com/photo-1568901346375-23c9450c58cd?q=80&w=720&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1550547660-d9450f859349?q=80&w=720&auto=format&fit=crop',
  ],
  Thai: [
    'https://images.unsplash.com/photo-1559314809-0d155014e29e?q=80&w=720&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1455619452474-d2be8b1e70cd?q=80&w=720&auto=format&fit=crop',
  ],
  Continental: [
    'https://images.unsplash.com/photo-1540189549336-e6e99c629fe0?q=80&w=720&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1473093295043-cdd812d0e601?q=80&w=720&auto=format&fit=crop',
  ],
  Chaat: [
    'https://images.unsplash.com/photo-1601050690597-df0568f70950?q=80&w=720&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1626132647523-66f5bf380027?q=80&w=720&auto=format&fit=crop',
  ],
  Bakery: [
    'https://images.unsplash.com/photo-1509440159596-0249088772ff?q=80&w=720&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1558961363-fa8fdf82db35?q=80&w=720&auto=format&fit=crop',
  ],
  Healthy: [
    'https://images.unsplash.com/photo-1512621776951-a57141f2eefd?q=80&w=720&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1490645935967-10de6ba17061?q=80&w=720&auto=format&fit=crop',
  ],
  Mughlai: [
    'https://images.unsplash.com/photo-1567188040759-fb8a883dc6d8?q=80&w=720&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1599487488170-d11ec9c172f0?q=80&w=720&auto=format&fit=crop',
  ],
  // Official-dataset cuisines without a dedicated pool above reuse the
  // closest photographic pool so cards stay appetising.
  Seafood: [
    'https://images.unsplash.com/photo-1615141982883-c7ad0e69fd62?q=80&w=720&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1559742811-822873691df8?q=80&w=720&auto=format&fit=crop',
  ],
  'Street Food': [
    'https://images.unsplash.com/photo-1601050690597-df0568f70950?q=80&w=720&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1626132647523-66f5bf380027?q=80&w=720&auto=format&fit=crop',
  ],
  Desserts: [
    'https://images.unsplash.com/photo-1551024506-0bccd828d307?q=80&w=720&auto=format&fit=crop',
    'https://images.unsplash.com/photo-1563805042-7684c019e1cb?q=80&w=720&auto=format&fit=crop',
  ],
};

const GENERIC = [
  'https://images.unsplash.com/photo-1504674900247-0877df9cc836?q=80&w=720&auto=format&fit=crop',
  'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?q=80&w=720&auto=format&fit=crop',
];

export function imageFor(cuisine: string | undefined, seed: number | string, ownUrl?: string | null): string {
  if (ownUrl) return ownUrl;
  const list = (cuisine && POOL[cuisine]) || GENERIC;
  // Deterministic hash so official string IDs (R001, D0001) work as seeds.
  const n = typeof seed === 'number' ? seed : String(seed).split('').reduce((a, ch) => a + ch.charCodeAt(0), 0);
  return list[Math.abs(n) % list.length];
}

export const HERO_IMAGE =
  'https://images.unsplash.com/photo-1504674900247-0877df9cc836?q=80&w=1600&auto=format&fit=crop';
export const GENIE_IMAGE =
  'https://images.unsplash.com/photo-1555396273-367ea4eb4db5?q=80&w=1200&auto=format&fit=crop';
