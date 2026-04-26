const FOOD_EMOJIS = {
  elma: '🍎', armut: '🍐', muz: '🍌', portakal: '🍊', mandalina: '🍊',
  üzüm: '🍇', çilek: '🍓', karpuz: '🍉', kavun: '🍈', şeftali: '🍑',
  ananas: '🍍', kivi: '🥝', limon: '🍋', avokado: '🥑', nar: '🍎',
  kiraz: '🍒', böğürtlen: '🫐',
  domates: '🍅', salatalık: '🥒', havuç: '🥕', biber: '🫑', soğan: '🧅',
  sarımsak: '🧄', patates: '🥔', marul: '🥬', ıspanak: '🥬', brokoli: '🥦',
  mısır: '🌽', mantar: '🍄', kabak: '🥒', patlıcan: '🍆',
  tavuk: '🍗', et: '🥩', biftek: '🥩', köfte: '🍖', balık: '🐟',
  somon: '🐟', ton: '🐟', karides: '🦐', yumurta: '🥚', sosis: '🌭',
  salam: '🥓', pastırma: '🥓', bacon: '🥓', hindi: '🍗',
  süt: '🥛', peynir: '🧀', yoğurt: '🥛', tereyağı: '🧈', ayran: '🥛',
  kefir: '🥛', lor: '🧀', kaşar: '🧀',
  ekmek: '🍞', simit: '🥨', kruvasan: '🥐', bagel: '🥯',
  pirinç: '🍚', bulgur: '🍚', makarna: '🍝', spagetti: '🍝', noodle: '🍜',
  yulaf: '🥣', müsli: '🥣', granola: '🥣',
  pizza: '🍕', hamburger: '🍔', burger: '🍔', 'patates kızartması': '🍟',
  döner: '🌯', dürüm: '🌯', lahmacun: '🥙', pide: '🥙', tost: '🥪',
  sandviç: '🥪', wrap: '🌯', taco: '🌮', sushi: '🍣',
  çikolata: '🍫', şeker: '🍬', lokum: '🍬', kek: '🍰', pasta: '🍰',
  kurabiye: '🍪', bisküvi: '🍪', dondurma: '🍦', baklava: '🥮', donut: '🍩',
  muffin: '🧁', tatlı: '🍮', puding: '🍮', bal: '🍯', reçel: '🍓',
  kahve: '☕', çay: '🍵', su: '💧', kola: '🥤', 'meyve suyu': '🧃',
  smoothie: '🥤', bira: '🍺', şarap: '🍷',
  çorba: '🍲', salata: '🥗', fasulye: '🫘', nohut: '🫘', mercimek: '🫘',
  ceviz: '🥜', fındık: '🥜', badem: '🥜', fıstık: '🥜',
  zeytin: '🫒', zeytinyağı: '🫒',
};

export function getEmoji(foodName) {
  if (!foodName) return '🍽️';
  const name = foodName.toLowerCase();
  if (FOOD_EMOJIS[name]) return FOOD_EMOJIS[name];
  for (const [key, emoji] of Object.entries(FOOD_EMOJIS)) {
    if (name.includes(key) || key.includes(name)) return emoji;
  }
  return '🍽️';
}