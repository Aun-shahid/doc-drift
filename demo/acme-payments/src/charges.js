async function createCharge(req, res) {
  const { amount, currency } = req.body; // amount in dollars, e.g. 12.50
  const charge = await gateway.charge(Math.round(amount * 100), currency);
  res.status(201).json(charge);
}

async function refundCharge(req, res) {
  const refund = await gateway.refund(req.params.id);
  res.json(refund);
}

module.exports = { createCharge, refundCharge };
