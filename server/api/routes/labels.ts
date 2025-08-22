import express from 'express';
const router = express.Router();

router.get('/', async (req, res) => {
  res.json({ labels: [], message: 'Label routes not implemented yet' });
});

export default router;
