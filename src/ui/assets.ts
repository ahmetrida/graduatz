import darkMatrix from "../../Brand-Assets/Binary-Matrix-Dark/binary-matrix-dark-mode.webp";
import lightMatrix from "../../Brand-Assets/Binary-Matrix-Light/binary-matrix-light-mode.webp";
import greenBrandImage from "./media/brand-mark-green.webp";
import brandImage from "./media/brand-mark.webp";
import greenAttachment from "./media/attachments/attached-file-icon-green.webp";
import pinkAttachment from "./media/attachments/attached-file-icon-pink.webp";
import purpleAttachment from "./media/attachments/attached-file-icon-purple.webp";
import saffronAttachment from "./media/attachments/attached-file-icon-saffron.webp";
import yellowAttachment from "./media/attachments/attached-file-icon-yellow.webp";
import cassian from "./media/mascots/cassian-neutral.webp";
import elowen from "./media/mascots/elowen-neutral.webp";
import lucan from "./media/mascots/lucan-neutral.webp";
import sabriel from "./media/mascots/sabriel-neutral.webp";
import soren from "./media/mascots/soren-neutral.webp";

function imageAsset(src: string, width: number, height: number) {
  return { src, width, height } as const;
}

const brandMark = imageAsset(brandImage, 80, 80);

// The Green reference has its own embedded book illustration in the same 40px slot.
export const brandMarks = {
  green: imageAsset(greenBrandImage, 80, 80),
  pink: brandMark, saffron: brandMark, yellow: brandMark, purple: brandMark,
};

export const matrixImages = {
  light: imageAsset(lightMatrix, 1440, 533),
  dark: imageAsset(darkMatrix, 1440, 533),
};

export const attachmentIcons = {
  green: imageAsset(greenAttachment, 126, 119),
  pink: imageAsset(pinkAttachment, 126, 119),
  saffron: imageAsset(saffronAttachment, 126, 119),
  yellow: imageAsset(yellowAttachment, 126, 119),
  purple: imageAsset(purpleAttachment, 126, 119),
};

export const mascotPortraits = {
  cassian: imageAsset(cassian, 320, 400),
  elowen: imageAsset(elowen, 320, 400),
  lucan: imageAsset(lucan, 320, 400),
  sabriel: imageAsset(sabriel, 320, 400),
  soren: imageAsset(soren, 320, 400),
};
