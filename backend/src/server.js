const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const config = require('./config');
const authRouter = require('./routes/auth');
const staffAuthRouter = require('./routes/staffAuth');
const adminRouter = require('./routes/admin');
const hospitalsRouter = require('./routes/hospitals');

function createApp() {
  const app = express();

  app.use(
    cors({
      origin: config.frontendUrl,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '10mb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'jeevansetu-backend' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/staff-auth', staffAuthRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/hospitals', hospitalsRouter);

  return app;
}

if (require.main === module) {
  const app = createApp();
  app.listen(config.port, () => {
    console.log(`JeevanSetu backend listening on http://localhost:${config.port}`);
  });
}

module.exports = { createApp };
