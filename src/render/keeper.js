// The Keeper, upper body (head to hips), facing right. Taken pixel-for-pixel
// from the user's sprite (art/reference/keeper-sprite.png); the drawn chain was
// removed because the game draws its own physical chain from the front glove.
// Drawn at the 2x render resolution. Legs are drawn in code so they can animate.
export const KEEPER_PAL = {"a": "#d2c3bd", "b": "#ccbbb5", "c": "#c0ada9", "d": "#af9b99", "e": "#a28c8d", "f": "#917b7f", "g": "#82676c", "h": "#6b5761", "i": "#683c42", "j": "#503c43", "k": "#3c333a", "l": "#393037", "m": "#472931", "n": "#372c32", "o": "#31282f", "p": "#2c2026", "q": "#261b21", "r": "#1f171d", "s": "#1b1419", "t": "#181217", "u": "#150f14", "v": "#050505"};
export const KEEPER_UPPER = [
  '.............g.....',
  '..........hh..b....',
  '........hdccfcj....',
  '......ggdaadbdff...',
  '......qfcbdadadack.',
  '.....hfdcfaagaea...',
  '......hfjberebmch..',
  '......jjicipdhqfh..',
  '.....gfjuflnnloh...',
  '.....heeabunnlu....',
  '....hecaeebusuj....',
  '....srrkbbeaadh....',
  '....gddkqfabehr....',
  '...gdaaantqdbeg....',
  '.kefaaadqkpisrr....',
  'hcaaaecjqlkoiosg...',
  '.rtgaafrqllinprb...',
  '..smraesolllfmsbc..',
  '...igqrtppkijfsgq..',
  '..tklsutspiiqpup...',
  '..qlls.sqmpmbcqmp..',
  '..tlq..usshngepii..',
  '..ofj.umifdmtstmmv.',
  '.....tmistqsolouje.',
  '...putstpomnllplso.',
  '...jjptmsijlllnntkk',
  '...jk.cupinllpplqok',
  '...kkucroimlosqlltg',
  '...p.tfqlimnotlllq.',
];
export const KEEPER_HIP = 29;   // legs are drawn in code from this row down
export const KEEPER_CX = 10;    // body centre column (hips)
