// app.json aynen kullanılır; yalnızca web sitesi derlenirken (scripts/build-web.sh) alt klasör ayarı eklenir
module.exports = ({ config }) =>
  process.env.WEB_BASE
    ? {
        ...config,
        web: { ...config.web, output: 'single' },
        experiments: { ...config.experiments, baseUrl: process.env.WEB_BASE },
      }
    : config;
