// Supported crops (a fixed product catalogue, not user data) with Hindi names and Agmarknet commodity names.
const CROPS = [
  { key: 'tomato', en: 'Tomato', hi: 'टमाटर', emoji: '🍅', agmark: ['Tomato'] },
  { key: 'potato', en: 'Potato', hi: 'आलू', emoji: '🥔', agmark: ['Potato'] },
  { key: 'onion', en: 'Onion', hi: 'प्याज', emoji: '🧅', agmark: ['Onion'] },
  { key: 'cauliflower', en: 'Cauliflower', hi: 'फूलगोभी', emoji: '🥦', agmark: ['Cauliflower'] },
  { key: 'cabbage', en: 'Cabbage', hi: 'पत्तागोभी', emoji: '🥬', agmark: ['Cabbage'] },
  { key: 'spinach', en: 'Spinach', hi: 'पालक', emoji: '🌿', agmark: ['Spinach'] },
  { key: 'brinjal', en: 'Brinjal', hi: 'बैंगन', emoji: '🍆', agmark: ['Brinjal'] },
  { key: 'okra', en: 'Okra', hi: 'भिंडी', emoji: '🫛', agmark: ['Bhindi(Ladies Finger)'] },
  { key: 'bottle_gourd', en: 'Bottle gourd', hi: 'लौकी', emoji: '🥒', agmark: ['Bottle gourd'] },
  { key: 'carrot', en: 'Carrot', hi: 'गाजर', emoji: '🥕', agmark: ['Carrot'] },
  { key: 'green_chilli', en: 'Green chilli', hi: 'हरी मिर्च', emoji: '🌶️', agmark: ['Green Chilli'] },
  { key: 'peas', en: 'Green peas', hi: 'मटर', emoji: '🫛', agmark: ['Peas Wet', 'Peas cod'] },
  { key: 'banana', en: 'Banana', hi: 'केला', emoji: '🍌', agmark: ['Banana', 'Banana - Green'] },
  { key: 'guava', en: 'Guava', hi: 'अमरूद', emoji: '🍐', agmark: ['Guava'] },
];

const CROP_KEYS = CROPS.map((c) => c.key);

const ORDER_STATUS = ['placed', 'offered', 'countered', 'accepted', 'ready', 'delivered', 'completed', 'rejected', 'cancelled'];

// Which side may take which action from which status (FR5, FR6).
const ORDER_RULES = {
  accept: { role: 'farmer', from: ['placed', 'offered'] },
  reject: { role: 'farmer', from: ['placed', 'offered', 'countered'] },
  counter: { role: 'farmer', from: ['placed', 'offered'] },
  accept_counter: { role: 'buyer', from: ['countered'] },
  cancel: { role: 'any', from: ['placed', 'offered', 'countered', 'accepted'] },
  ready: { role: 'farmer', from: ['accepted'] },
  delivered: { role: 'farmer', from: ['ready'] },
  complete: { role: 'buyer', from: ['delivered'] },
  mark_paid: { role: 'farmer', from: ['delivered', 'completed'] },
  dispute: { role: 'any', from: ['accepted', 'ready', 'delivered', 'completed'] },
};

module.exports = { CROPS, CROP_KEYS, ORDER_STATUS, ORDER_RULES };
