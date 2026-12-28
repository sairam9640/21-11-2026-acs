import express from 'express';
import { speedtestRouter } from './routes/speedtestRoutes.js';

/**
 * Speed test on a machine of its own, inside the ISP's network. It needs no database and no secrets.
 * Start: SPEEDTEST_PORT=8080 npm run speedtest:server, with HTTPS in front of it.
 */
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
app.use('/api/speedtest', speedtestRouter);
app.use((_req, res) => res.status(404).end());

const port = Number(process.env.SPEEDTEST_PORT) || 8080;
app.listen(port, () => console.log(`Speed test server on port ${port}`));
