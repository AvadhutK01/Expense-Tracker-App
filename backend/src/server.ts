import express, { Request, Response } from 'express';
import categoriesRouter from './routes/categoriesRoute.js';
import chatRouter from './routes/chatRoutes.js';
import dotenv from "dotenv";
import connectToDatabase from './utils/dbConnection.js';
import cors from 'cors';

dotenv.config();

const app = express();

app.use(cors({
  origin: '*',
}));

app.use(express.json());

// Ensure MongoDB connection is established before handling any request (especially on Vercel cold starts)
app.use(async (_req, res, next) => {
  try {
    await connectToDatabase();
    next();
  } catch (err) {
    console.error('Database connection middleware error:', err);
    res.status(500).json({ message: 'Database connection failed' });
  }
});

app.get('/', (req: Request, res: Response) => {
  res.send('Hello from Express + TypeScript 🎉');
});

app.post('/echo', (req: Request, res: Response) => {
  res.json({ youSent: req.body });
});

app.use('/categories', categoriesRouter);
app.use('/chat', chatRouter);

connectToDatabase().then(() => {
  app.listen(7000, () => {
    console.log(`🚀 Server is running`);
  });
}).catch((err) => {
  console.log("Database connection failed:", err);
  process.exit(1);
});

export default app;
