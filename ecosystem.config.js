module.exports = {
  apps: [{
    name: 'media-library',
    script: 'node_modules/next/dist/bin/next',
    args: 'start -p 3000',
    cwd: 'E:/VSCode_vault/media-asset-library',
    instances: 1,
    exec_mode: 'fork',
    autorestart: true,
    watch: false,
    env: {
      NODE_ENV: 'production'
    }
  }]
};
