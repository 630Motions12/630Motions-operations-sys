const path = require('node:path');

module.exports = {
  apps: [
    {
      name: '630motions',
      script: 'dist/server.js',
      cwd: path.resolve(__dirname, '..', 'server'),
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      max_memory_restart: '512M',
      restart_delay: 2000,
      time: true,
      env: {
        NODE_ENV: 'production',
      },
    },
  ],
};
