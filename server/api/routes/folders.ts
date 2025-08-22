import express from 'express';
const router = express.Router();

router.get('/', async (req, res) => {
  res.json({ folders: [], message: 'Folder routes not implemented yet' });
});

export default router;
