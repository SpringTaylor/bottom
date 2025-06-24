let images = [];
let backgroundImages = [];
let overlayImages = {};  // 存放 z.png（静态覆盖）
let followImages = {};   // 存放 s.png（鼠标跟随）
let bImage, topImage, bottomImage;
let currentImageIndex = 0;
let initialZoom = 0.2;
let zoomLevel = initialZoom;
let zoomSpeed = 0.07;
let maxZoom = 2;
let lastScrollTime = 0;
let imgWidths = [], imgHeights = [];
let bgWidths = [], bgHeights = [];

// b.png 相关参数
let bX, bY, bSize, velocityX, velocityY;
let bWidth = 1440, bHeight = 993;

function preload() {
  let filenames = ['4.1.png', '4.2.png', '4.3.png', '4.4.png'];
  let bgFilenames = {
    '4.1.png': '4.11.png',
    '4.2.png': '4.21.png',
    '4.3.png': '4.31.png',
    '4.4.png': '4.41.png'
  };
  let overlayFilenames = {
    '4.1.png': '4.1z.png',
    '4.2.png': '4.2z.png',
    '4.3.png': '4.3z.png',
    '4.4.png': '4.4z.png'
  };
  let followFilenames = {
    '4.1.png': '4.1s.png',
    '4.2.png': '4.2s.png',
    '4.3.png': '4.3s.png',
    '4.4.png': '4.4s.png'
  };

  for (let i = 0; i < filenames.length; i++) {
    images[i] = loadImage(filenames[i], img => saveOriginalSize(img, i));
    backgroundImages[i] = null;

    if (bgFilenames.hasOwnProperty(filenames[i])) {
      backgroundImages[i] = loadImage(bgFilenames[filenames[i]], img => saveBgSize(img, i));
    }

    if (overlayFilenames.hasOwnProperty(filenames[i])) {
      overlayImages[i] = loadImage(overlayFilenames[filenames[i]]);
    } else {
      overlayImages[i] = null;
    }

    if (followFilenames.hasOwnProperty(filenames[i])) {
      followImages[i] = loadImage(followFilenames[filenames[i]]);
    } else {
      followImages[i] = null;
    }
  }

  bImage = loadImage('b.png');
  topImage = loadImage('4z.png');
  bottomImage = loadImage('4b.png');
}

// 存储前景图片的原始尺寸
function saveOriginalSize(img, index) {
  imgWidths[index] = img.width;
  imgHeights[index] = img.height;
}

// 存储背景图片的原始尺寸
function saveBgSize(img, index) {
  bgWidths[index] = img.width;
  bgHeights[index] = img.height;
}

function setup() {
  createCanvas(1920, 1080);
  imageMode(CENTER);

  // 初始化 b.png 位置和速度
  bX = random(width);
  bY = random(height);
  bSize = 1;
  velocityX = random(2, 4);
  velocityY = random(2, 4);
}

function draw() {
  background(255);

  // **最底层背景图 4b.png**
  image(bottomImage, width / 2, height / 2, width, height);

  // **计算 b.png 透明度和缩放**
  let bAlpha = map(sin(millis() * 0.002), -1, 1, 200, 200);
  let bScale = map(sin(millis() * 0.0018), -1, 1, 0.9, 1.1);

  // 更新 b.png 位置
  bX += velocityX;
  bY += velocityY;

  // 碰到边界反弹
  if (bX < bWidth / 2 || bX > width - bWidth / 2) velocityX *= -1;
  if (bY < bHeight / 2 || bY > height - bTHeight / 2) velocityY *= -1;

  // **绘制 b.png**
  tint(255, bAlpha);
  image(bImage, bX, bY, bWidth * bScale, bHeight * bScale);
  noTint();

  let img = images[currentImageIndex];
  let bgImg = backgroundImages[currentImageIndex];
  let overlayImg = overlayImages[currentImageIndex];
  let followImg = followImages[currentImageIndex];

  if (img) {
    let newWidth = imgWidths[currentImageIndex] * zoomLevel;
    let newHeight = imgHeights[currentImageIndex] * zoomLevel;

    // **背景透明度（呼吸效果）**
    let alpha = map(sin(millis() * 0.0015), -1, 1, 100, 255);

    // **背景图**
    if (bgImg) {
      let bgWidth = bgWidths[currentImageIndex] * zoomLevel;
      let bgHeight = bgHeights[currentImageIndex] * zoomLevel;
      
      tint(255, alpha);
      image(bgImg, width / 2, height / 2, bgWidth, bgHeight);
      noTint();
    }

    // **前景图**
    image(img, width / 2, height / 2, newWidth, newHeight);

    // **叠加图层（z.png）**
    if (overlayImg) {
      image(overlayImg, width / 2, height / 2, overlayImg.width, overlayImg.height);
    }

    // **鼠标跟随图层（s.png）**
    if (followImg) {
      image(followImg, mouseX, mouseY, followImg.width, followImg.height);
    }
  }

  // **最上层的 4z.png**
  image(topImage, width / 2, height / 2, topImage.width, topImage.height);
}

function mouseWheel(event) {
  let currentTime = millis();
  if (currentTime - lastScrollTime < 100) return false;
  lastScrollTime = currentTime;

  if (event.delta > 0) {
    zoomLevel += zoomSpeed;
    if (zoomLevel >= maxZoom) {
      currentImageIndex = (currentImageIndex + 1) % images.length;
      zoomLevel = initialZoom;
    }
  } else {
    zoomLevel = max(initialZoom, zoomLevel - zoomSpeed);
    if (zoomLevel <= initialZoom && event.delta < 0) {
      currentImageIndex = (currentImageIndex - 1 + images.length) % images.length;
      zoomLevel = maxZoom;
    }
  }

  return false;
}