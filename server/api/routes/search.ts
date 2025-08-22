import express from 'express';
const router = express.Router();

router.get('/', async (req, res) => {
  res.json({ results: [], message: 'Search routes not implemented yet' });
});

export default router;
