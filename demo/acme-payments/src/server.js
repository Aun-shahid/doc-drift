const express = require('express');
const { rateLimit } = require('./rate-limit');
const { createCharge, refundCharge } = require('./charges');

const PORT = process.env.PORT || 3000;
const RATE_LIMIT_PER_MIN = 100;
const apiKey = process.env.PAYMENTS_API_KEY;

const app = express();
app.use(express.json());
app.use(rateLimit({ perMinute: RATE_LIMIT_PER_MIN }));

app.post('/v1/charges', auth(apiKey), createCharge);
app.post('/v1/charges/:id/refund', auth(apiKey), refundCharge);

app.listen(PORT, () => console.log(`payments listening on ${PORT}`));
