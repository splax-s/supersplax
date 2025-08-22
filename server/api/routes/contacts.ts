import express from 'express';
const router = express.Router();

router.get('/', async (req, res) => {
  res.json({ contacts: [], message: 'Contact routes not implemented yet' });
});

export default router;
