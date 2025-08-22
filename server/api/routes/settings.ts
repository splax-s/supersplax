import express from 'express';
const router = express.Router();

router.get('/', async (req, res) => {
  res.json({ settings: {}, message: 'Settings routes not implemented yet' });
});

export default router;
