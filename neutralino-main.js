const { app, server } = require('@neutralinojs/lib');
const path = require('path');
const { exec } = require('child_process');

// 启动 Express 服务
const serverProcess = exec(`node ${path.join(__dirname, 'server.js')}`);

// 当 Neutralino 窗口准备好时
app.on('ready', () => {
  // 自动打开浏览器访问本地服务
  const url = `http://localhost:26565`;
  console.log(`✅ 应用启动成功: ${url}`);
});

// 退出时关闭服务
app.on('exit', () => {
  serverProcess.kill();
});