const express = require('express');
const multer = require('multer');
const Jimp = require('jimp');
const Tesseract = require('tesseract.js');
const ffmpeg = require('fluent-ffmpeg');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(express.static('.'));
app.use(express.json());

// ✅ 打包后也能找到 ffmpeg（我内置进去）
const ffmpegPath = path.join(process.cwd(), 'ffmpeg.exe');
ffmpeg.setFfmpegPath(ffmpegPath);

const UPLOAD = path.join(__dirname, 'uploads');
const FRAMES = path.join(__dirname, 'frames');

if (!fs.existsSync(UPLOAD)) fs.mkdirSync(UPLOAD);
if (!fs.existsSync(FRAMES)) fs.mkdirSync(FRAMES);

const storage = multer.diskStorage({
  destination: UPLOAD,
  filename: (_, file, cb) => cb(null, 'video.mp4')
});
const upload = multer({ storage });

app.post('/clear', (req, res) => {
  try {
    for (const f of fs.readdirSync(UPLOAD)) fs.unlinkSync(path.join(UPLOAD, f));
    for (const f of fs.readdirSync(FRAMES)) fs.unlinkSync(path.join(FRAMES, f));
    res.json({ ok: 1 });
  } catch (e) {
    res.json({ ok: 0 });
  }
});

app.post('/upload', upload.single('video'), (req, res) => {
  res.json({ ok: 1 });
});

// 捕获帧并返回识别结果 + 保存带时间戳的图片
app.post('/capture', async (req, res) => {
  const { top, height, width, currentTime } = req.body;
  const time = currentTime || 0;
  const video = path.join(UPLOAD, 'video.mp4');
  const out = path.join(FRAMES, 'live.png');
  
  // 保存历史帧
  const ts = Math.round(time);
  const historyFrame = path.join(FRAMES, `${ts}.png`);

  if (fs.existsSync(out)) fs.unlinkSync(out);

  ffmpeg(video)
    .outputOptions('-ss', time.toFixed(3))
    .outputOptions('-vframes', 1)
    .output(out)
    .on('end', async () => {
      try {
        // 保存到历史帧
        fs.copyFileSync(out, historyFrame);

        const img = await Jimp.read(out);
        const w = img.bitmap.width;
        const h = img.bitmap.height;

        const topPx = Math.round(h * top / 100);
        const heightPx = Math.round(h * height / 100);
        const widthPx = Math.round(w * width / 100);
        const leftPx = Math.round((w - widthPx) / 2);

        const cropped = img.clone()
          .crop(leftPx, topPx, widthPx, heightPx)
          .contrast(0.4)
          .greyscale()
          .normalize();

        const buf = await cropped.getBufferAsync(Jimp.MIME_PNG);

        const { data: { text } } = await Tesseract.recognize(buf, 'chi_sim', {
          tessedit_pageseg_mode: 6
        });

        let cleanText = text.trim().replace(/\s+/g, '');
        cleanText = cleanText.replace(/[^\u4e00-\u9fa5，。、；：？！]/g, '');
        cleanText = cleanText.length >= 4 ? cleanText : '';

        res.json({
          text: cleanText,
          time: ts,
          frame: `/frames/${ts}.png`
        });
      } catch (e) {
        res.json({ text: '', time: ts, frame: '' });
      }
    })
    .on('error', () => {
      res.json({ text: '', time: 0, frame: '' });
    })
    .run();
});

// 提供帧图片访问
app.get('/frames/:file', (req, res) => {
  const p = path.join(FRAMES, req.params.file);
  if (fs.existsSync(p)) res.sendFile(p);
  else res.sendStatus(404);
});

const PORT = 26565;

app.listen(PORT, () => {
  console.log('✅ 启动成功！浏览器访问：http://localhost:26565');
  require('child_process').exec(`start http://localhost:26565`);
});