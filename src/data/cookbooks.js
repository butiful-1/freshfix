// Old2New digital cookbooks sold on the website (old2new.app/cookbooks).
// One catalog for the storefront pages, the prerender pass and the server:
// the checkout charges `priceCents` from THIS file (never a price sent by the
// browser) and delivery hands out `pdf` from the private "cookbooks" bucket.
//
// Adding a book: add an entry, put cover/samples in public/cookbooks/<slug>/,
// upload the PDF to the private bucket as <slug>.pdf, set visible: true.
//
// Website only. The installed apps (iOS = App Store, Android = Google Play TWA)
// never show these pages' Buy button; store rules require their own billing
// for digital goods sold in apps.

const INSIDE = [
  '50 complete recipes',
  '110-page digital cookbook',
  'Breakfast, lunch, dinner, snacks/sides and dessert sections',
  'Ingredients and step-by-step directions',
  'Nutrition estimates per serving',
  'Old2New "What We Made New" notes',
  'Beautiful finished-dish recipe photography',
]

export const COOKBOOKS = [
  {
    slug: 'comfort-food-made-new',
    title: 'Comfort Food, Made New',
    shortTitle: 'Comfort Food',
    tagline: 'Same comfort. Made new.',
    priceCents: 1299,
    visible: true,
    description: [
      'Comfort Food, Made New brings 50 familiar favorites back to the table with thoughtful ingredient changes and the comforting flavors you already love.',
      'From Golden Biscuit Chicken Pot Pie to Fudgy Black Bean Brownies, every recipe keeps the comfort and quietly improves the ingredients.',
    ],
    highlights: ['Golden Biscuit Chicken Pot Pie', 'Blueberry Oat Pancakes', 'Apple Oat Crisp'],
    inside: INSIDE,
    samples: [
      { src: 'sample-1.jpg', alt: 'Blueberry oat pancakes from Comfort Food, Made New' },
      { src: 'sample-2.jpg', alt: 'Chicken pot pie from Comfort Food, Made New' },
      { src: 'sample-3.jpg', alt: 'Apple oat crisp from Comfort Food, Made New' },
    ],
    pdf: { path: 'comfort-food-made-new.pdf', fileName: 'Old2New - Comfort Food, Made New.pdf' },
    shopifyHandle: 'comfort-food-made-new-50-recipe-digital-cookbook',
  },
  {
    slug: 'high-protein-made-simple',
    title: 'High Protein, Made Simple',
    shortTitle: 'High Protein',
    tagline: 'Same comfort. Made new.',
    priceCents: 1299,
    visible: true,
    description: [
      'High Protein, Made Simple brings the Old2New approach to 50 everyday meals built around satisfying, protein-forward ingredients, without turning dinner into a science project.',
      'Think Creamy Tuscan Chicken Pasta, Greek Chicken Power Bowls and Chocolate Peanut Butter Protein Cups.',
    ],
    highlights: ['Creamy Tuscan Chicken Pasta', 'Greek Chicken Power Bowls', 'Chocolate Peanut Butter Protein Cups'],
    inside: INSIDE,
    samples: [
      { src: 'sample-1.jpg', alt: 'Blueberry protein overnight oats from High Protein, Made Simple' },
      { src: 'sample-2.jpg', alt: 'Creamy Tuscan chicken pasta from High Protein, Made Simple' },
      { src: 'sample-3.jpg', alt: 'Chocolate peanut butter protein cups from High Protein, Made Simple' },
    ],
    pdf: { path: 'high-protein-made-simple.pdf', fileName: 'Old2New - High Protein, Made Simple.pdf' },
    shopifyHandle: 'high-protein-made-simple-50-recipe-digital-cookbook',
  },
  {
    slug: 'diabetic-friendly-favorites',
    title: 'Diabetic-Friendly Favorites',
    shortTitle: 'Diabetic-Friendly',
    tagline: 'Same comfort. Made new.',
    priceCents: 1299,
    visible: true,
    description: [
      'Diabetic-Friendly Favorites brings 50 familiar, satisfying recipes built around balanced carbohydrates, fiber-rich ingredients, useful protein and thoughtful portions.',
      'From Mushroom & Spinach Breakfast Polenta Bowls to Chicken Piccata with Artichokes & Green Beans and Baked Pears with Walnut-Oat Crumble. Familiar flavors come first, with ingredient choices that make sense for everyday eating.',
    ],
    highlights: ['Chicken Piccata with Artichokes & Green Beans', 'Ginger Sesame Salmon', 'Baked Pears with Walnut-Oat Crumble'],
    inside: INSIDE,
    samples: [
      { src: 'sample-1.jpg', alt: 'Mushroom and spinach breakfast polenta bowl page from Diabetic-Friendly Favorites' },
      { src: 'sample-4.jpg', alt: 'Chicken piccata with artichokes and green beans page from Diabetic-Friendly Favorites' },
      { src: 'sample-8.jpg', alt: 'Baked pears with walnut-oat crumble page from Diabetic-Friendly Favorites' },
    ],
    pdf: { path: 'diabetic-friendly-favorites.pdf', fileName: 'Old2New - Diabetic-Friendly Favorites.pdf' },
    shopifyHandle: 'diabetic-friendly-favorites-50-recipe-digital-cookbook',
  },
  // Sold on Shopify too; not shown on the website until Kim decides.
  {
    slug: 'glp-1-friendly-favorites',
    title: 'GLP-1 Friendly Favorites',
    shortTitle: 'GLP-1 Friendly',
    tagline: 'Same comfort. Made new.',
    priceCents: 1299,
    visible: false,
    description: [
      'GLP-1 Friendly Favorites brings 50 satisfying, protein-forward recipes sized for smaller appetites and steady energy.',
      'From Berry Greek Yogurt Protein Bowls to Lemon Herb Chicken with Green Beans. Gentle portions, real ingredients and familiar flavors, with none of the diet-culture rules.',
    ],
    highlights: ['Berry Greek Yogurt Protein Bowls', 'Creamy Tuscan Chicken', 'Strawberry Cottage Cheese Mousse'],
    inside: INSIDE,
    samples: [
      { src: 'sample-1.jpg', alt: 'Spinach cottage cheese egg cups from GLP-1 Friendly Favorites' },
      { src: 'sample-2.jpg', alt: 'Creamy Tuscan chicken from GLP-1 Friendly Favorites' },
      { src: 'sample-3.jpg', alt: 'Strawberry cottage cheese mousse from GLP-1 Friendly Favorites' },
    ],
    pdf: { path: 'glp-1-friendly-favorites.pdf', fileName: 'Old2New - GLP-1 Friendly Favorites.pdf' },
    shopifyHandle: 'glp-1-friendly-favorites-50-recipe-digital-cookbook',
  },
  {
    slug: 'mediterranean-made-easy',
    title: 'Mediterranean Made Easy',
    shortTitle: 'Mediterranean',
    tagline: 'Same comfort. Made new.',
    priceCents: 1299,
    visible: false,
    description: [
      'Mediterranean Made Easy brings together 50 approachable recipes built around vegetables, whole grains, beans, seafood, poultry, yogurt, herbs and olive oil, with ingredients from a regular grocery store.',
      'Think Chicken Souvlaki with Lemon Potatoes, Shrimp Orzo with Spinach & Feta and Orange Almond Olive Oil Cake.',
    ],
    highlights: ['Chicken Souvlaki with Lemon Potatoes', 'Shrimp Orzo with Spinach & Feta', 'Orange Almond Olive Oil Cake'],
    inside: INSIDE,
    samples: [
      { src: 'sample-1.jpg', alt: 'Greek yogurt berry walnut bowl from Mediterranean Made Easy' },
      { src: 'sample-2.jpg', alt: 'Chicken souvlaki from Mediterranean Made Easy' },
      { src: 'sample-3.jpg', alt: 'Orange almond olive oil cake from Mediterranean Made Easy' },
    ],
    pdf: { path: 'mediterranean-made-easy.pdf', fileName: 'Old2New - Mediterranean Made Easy.pdf' },
    shopifyHandle: 'mediterranean-made-easy-50-recipe-digital-cookbook',
  },
]

export const VISIBLE_COOKBOOKS = COOKBOOKS.filter(b => b.visible)

// Books that can be bought. Hidden books cannot be purchased, even by a
// hand-made request, but a buyer who already owns one can still download it.
export function getCookbook(slug, { includeHidden = false } = {}) {
  const b = COOKBOOKS.find(x => x.slug === slug)
  if (!b) return null
  return b.visible || includeHidden ? b : null
}

export const coverUrl = (b) => `/cookbooks/${b.slug}/cover.jpg`
export const sampleUrl = (b, s) => `/cookbooks/${b.slug}/${s.src}`
export const formatPrice = (cents) => `$${(cents / 100).toFixed(2)}`
