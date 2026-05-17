require('dotenv').config();
const express = require('express');
const cors = require('cors');
const path = require('path');

const optimizeRouter = require('./backend/routes/optimize');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'frontend')));

app.use('/api/optimize', optimizeRouter);

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'frontend', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Prompt Optimizer running on http://localhost:${PORT}`);
});
