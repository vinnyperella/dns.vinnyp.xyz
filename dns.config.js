module.exports = {
  apps: [
    {
      name: "dns.vinnyp.xyz",
      script: "./server.js",
      cwd: __dirname,
      env: {
        PORT: 5000,
        HOST: "127.0.0.1"
      }
    }
  ]
};
