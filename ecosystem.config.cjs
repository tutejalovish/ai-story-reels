module.exports = {
  apps: [
    {
      name: 'ai-story-reels',
      script: 'src/scheduler.js',
      autorestart: true,
      max_restarts: 10,
      time: true,
      env: { NODE_ENV: 'production', TZ: 'Asia/Kolkata' },
    },
  ],
};
