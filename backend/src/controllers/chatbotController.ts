import { Request, Response } from 'express';
import { GoogleGenAI, Type, FunctionDeclaration } from '@google/genai';
import Category from '../models/categoriesModel.js';
import TransactionLog from '../models/transactionLogModel.js';
import NoteModel from '../models/notesModel.js';
import dotenv from 'dotenv';

dotenv.config();

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

// Define tools
const functionDeclarations: FunctionDeclaration[] = [
  {
    name: 'getCategories',
    description: 'Get all the categories and their current amounts from the database. Use this to summarize data.',
  },
  {
    name: 'getRecentTransactions',
    description: 'Get the 10 most recent transactions (additions or subtractions).',
  },
  {
    name: 'getFinancialAnalytics',
    description: 'Get aggregated financial analytics including monthly income vs expenses, total spent vs total saved/added, and per-category spending totals for a time period (this_month, this_year, or all_time). Use this whenever the user asks for income vs expenses, spending vs savings, monthly trends, or yearly/monthly graphs.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        period: {
          type: Type.STRING,
          description: 'The time period to aggregate.',
          enum: ['this_month', 'this_year', 'all_time'],
        },
      },
      required: ['period'],
    },
  },
  {
    name: 'modifyCategoryAmount',
    description: 'Add or reduce money from a category.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        categoryName: {
          type: Type.STRING,
          description: 'The name of the category (e.g., Food, Travel, Salary). It must closely match an existing category.',
        },
        amount: {
          type: Type.NUMBER,
          description: 'The amount to add or subtract.',
        },
        action: {
          type: Type.STRING,
          description: 'Whether to add or subtract.',
          enum: ['add', 'subtract'],
        },
        note: {
          type: Type.STRING,
          description: 'A note explaining the transaction.',
        },
      },
      required: ['categoryName', 'amount', 'action', 'note'],
    },
  },
  {
    name: 'getNote',
    description: 'Get the current user note from the database.',
  },
  {
    name: 'updateNote',
    description: 'Update the user note in the database. IMPORTANT: This replaces the full note content, so you MUST call getNote first and include all existing notes you want to keep alongside your updates.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        content: {
          type: Type.STRING,
          description: 'The new content of the note.',
        },
      },
      required: ['content'],
    },
  },
  {
    name: 'generateChart',
    description: 'Generate a visual chart (bar, line, or pie) to display in the chat. Use datasets for multi-series line charts (e.g. Income vs Expenses), or values for single-series bar/line/pie charts.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        chartType: {
          type: Type.STRING,
          description: 'The type of chart to render.',
          enum: ['bar', 'line', 'pie'],
        },
        title: {
          type: Type.STRING,
          description: 'A short descriptive title for the chart.',
        },
        labels: {
          type: Type.ARRAY,
          description: 'Labels for each data point, bar, or pie slice.',
          items: { type: Type.STRING },
        },
        values: {
          type: Type.ARRAY,
          description: 'Numeric values corresponding 1-to-1 with labels (for single-series bar, line, or pie charts).',
          items: { type: Type.NUMBER },
        },
        datasets: {
          type: Type.ARRAY,
          description: 'Optional multiple series for comparing two or more metrics over the same labels (e.g. Income vs Expenses). Best used with chartType="line".',
          items: {
            type: Type.OBJECT,
            properties: {
              label: { type: Type.STRING, description: 'Series name (e.g. Income, Expenses).' },
              values: {
                type: Type.ARRAY,
                items: { type: Type.NUMBER },
                description: 'Numeric values matching labels.',
              },
            },
            required: ['label', 'values'],
          },
        },
      },
      required: ['chartType', 'title', 'labels'],
    },
  },
];

export const chatWithAi = async (req: Request, res: Response): Promise<void> => {
  try {
    const { message, history } = req.body;

    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      return;
    }

    const sanitizedHistory = Array.isArray(history)
      ? history
          .filter(
            (m: any) =>
              (m?.role === 'user' || m?.role === 'model') &&
              typeof m?.parts?.[0]?.text === 'string' &&
              m.parts[0].text.trim().length > 0
          )
          .map((m: any) => ({
            role: m.role as 'user' | 'model',
            parts: [{ text: m.parts[0].text.trim() }],
          }))
      : [];

    while (sanitizedHistory.length > 0 && sanitizedHistory[0].role !== 'user') {
      sanitizedHistory.shift();
    }

    const chat = ai.chats.create({
      model: 'gemini-3.5-flash-lite',
      config: {
        systemInstruction: `
        You are a friendly, flexible, and helpful personal financial assistant for an Expense Tracker app.
        You can have natural conversations about financial planning, budgeting, salary changes, savings goals, and spending habits, as well as manage the user's categories, transactions, charts, and notes.
        - If the user shares future plans (like an upcoming salary increase, goal, or budget idea) without asking to modify a current balance right now, respond naturally with helpful advice or offer to update their budget/notes—do NOT force a tool call with missing numbers.
        - If the user asks you to add or reduce a specific amount in a category right now, use the modifyCategoryAmount tool.
        - If the user asks to save, add to, or update a note or reminder, you MUST first call getNote to read the existing note, then merge/update only the requested parts while preserving all other existing content before calling updateNote (unless the user explicitly asks to replace or clear the entire note).
        Today's date is ${new Date().toISOString().split('T')[0]}.
        If the user asks for a graph, chart, plot, or visual breakdown:
        - NEVER default to plotting all categories unless the user specifically asked for a breakdown by category.
        - If they ask for "income and expenses" (e.g. this year or monthly), call getFinancialAnalytics first, then call generateChart with chartType="line", labels as the month names, and datasets containing two series: "Income" and "Expenses".
        - If they ask for "how much spent vs how much saved" (or spent vs saved), call getFinancialAnalytics first, then call generateChart with chartType="pie" (or "bar"), labels=["Spent", "Saved"], and values=[totalExpense, totalSaved] (ONLY those 2 items, not all categories).
        - If they ask for category-wise spending or balances, use getFinancialAnalytics or getCategories and plot the categories.
        Always be polite and keep your answers concise.
        If a category doesn't exist when trying to modify, explain that to the user.
        The project currency is INR (₹/Rs) only. Always format your amounts using this currency.
        IMPORTANT: Always format your responses using clean Markdown. Use **bolding** for amounts or key terms, and use lists or bullet points for readability. DO NOT use raw text dumps.
        `,
        tools: [{ functionDeclarations }],
        temperature: 0.4,
      },
      history: sanitizedHistory,
    });

    let response = await chat.sendMessage({ message });

    // Handle chained or parallel function calls
    const MAX_TOOL_ROUNDS = 5;
    let round = 0;
    let didReadNoteInRequest = false;
    let generatedChart: {
      chartType: 'bar' | 'line' | 'pie';
      title: string;
      labels: string[];
      values: number[];
      datasets?: { label: string; values: number[] }[];
    } | null = null;

    while (response.functionCalls && response.functionCalls.length > 0 && round < MAX_TOOL_ROUNDS) {
      round++;
      const functionResponses = [];

      for (const call of response.functionCalls) {
        let toolResult: any = {};

        if (call.name === 'getCategories') {
          const categories = await Category.find().lean();
          toolResult = { categories };
        } else if (call.name === 'getRecentTransactions') {
          const logs = await TransactionLog.find().sort({ createdAt: -1 }).limit(10).lean();
          toolResult = { logs };
        } else if (call.name === 'getFinancialAnalytics') {
          const args = call.args as any;
          const period = args?.period || 'this_year';
          const now = new Date();
          let startDate: Date | null = null;

          if (period === 'this_month') {
            startDate = new Date(now.getFullYear(), now.getMonth(), 1);
          } else if (period === 'this_year') {
            startDate = new Date(now.getFullYear(), 0, 1);
          }

          const categories = await Category.find().lean();
          const expenseCategoryIds = categories
            .filter((c) => c.isUsedForExpense !== false)
            .map((c) => c._id);

          const query = {
            ...(startDate ? { createdAt: { $gte: startDate } } : {}),
            categoryId: { $in: expenseCategoryIds },
          };
          const logs = await TransactionLog.find(query).sort({ createdAt: 1 }).lean();

          const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
          const monthlyMap: Record<string, { month: string; income: number; expense: number }> = {};
          const categoryMap: Record<string, { categoryName: string; added: number; spent: number }> = {};

          let totalIncome = 0;
          let totalExpense = 0;

          for (const log of logs) {
            const d = new Date(log.createdAt);
            const monthKey = period === 'all_time'
              ? `${monthNames[d.getMonth()]} ${String(d.getFullYear()).slice(-2)}`
              : monthNames[d.getMonth()];

            if (!monthlyMap[monthKey]) {
              monthlyMap[monthKey] = { month: monthKey, income: 0, expense: 0 };
            }

            if (log.changeType === 'add') {
              totalIncome += log.changeAmount;
              monthlyMap[monthKey].income += log.changeAmount;
            } else {
              totalExpense += log.changeAmount;
              monthlyMap[monthKey].expense += log.changeAmount;
            }

            if (!categoryMap[log.categoryName]) {
              categoryMap[log.categoryName] = { categoryName: log.categoryName, added: 0, spent: 0 };
            }
            if (log.changeType === 'add') {
              categoryMap[log.categoryName].added += log.changeAmount;
            } else {
              categoryMap[log.categoryName].spent += log.changeAmount;
            }
          }

          const currentSavingsBalance = categories
            .filter((c) => c.name.toLowerCase() !== 'loan' && (c.name.toLowerCase() === 'savings' || c.isAddToSavings))
            .reduce((sum, c) => sum + (c.amount || 0), 0);

          const netSavedInPeriod = Math.max(0, totalIncome - totalExpense);

          toolResult = {
            period,
            totals: {
              totalIncome,
              totalExpense,
              netSavedInPeriod,
              currentSavingsBalance,
            },
            monthlyBreakdown: Object.values(monthlyMap),
            categoryActivity: Object.values(categoryMap),
          };
        } else if (call.name === 'getNote') {
          didReadNoteInRequest = true;
          const note = await NoteModel.findOne().lean();
          toolResult = { note: note ? note.content : 'No note exists yet.' };
        } else if (call.name === 'updateNote') {
          const args = call.args as any;
          const { content } = args;
          let note = await NoteModel.findOne();
          if (note && note.content?.trim() && !didReadNoteInRequest) {
            toolResult = {
              error: 'Cannot overwrite existing note without reading it first. Merge your changes with existingNote and call updateNote again.',
              existingNote: note.content,
            };
            didReadNoteInRequest = true;
          } else {
            if (!note) {
              note = await NoteModel.create({ content });
            } else {
              note.content = content;
              await note.save();
            }
            toolResult = { success: true, message: 'Note updated successfully.', note: note.content };
          }
        } else if (call.name === 'modifyCategoryAmount') {
          const args = call.args as any;
          const categoryName = String(args?.categoryName || '').trim();
          const amount = Number(args?.amount);
          const action = args?.action === 'add' || args?.action === 'subtract' ? args.action : null;
          const note = String(args?.note || '').trim();
          const escapedName = categoryName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

          if (!categoryName || !Number.isFinite(amount) || amount <= 0 || !action) {
            toolResult = {
              error: 'A valid categoryName, positive numeric amount, and action (add or subtract) are required.',
            };
          } else {
            // Find closest category by name (case insensitive)
            const category = await Category.findOne({ name: { $regex: new RegExp(escapedName, 'i') } });

            if (!category) {
              toolResult = { error: `Category '${categoryName}' not found.` };
            } else {
              const previousAmount = category.amount;
              const newAmount = action === 'add' ? previousAmount + amount : previousAmount - amount;

              if (newAmount < 0) {
                toolResult = { error: `Insufficient funds in category '${category.name}'. Current amount: ${previousAmount}.` };
              } else {
                category.amount = newAmount;
                await category.save();

                await TransactionLog.create({
                  categoryId: category._id,
                  categoryName: category.name,
                  changeType: action,
                  changeAmount: amount,
                  previousAmount,
                  newAmount,
                  transaction_note: note,
                });

                toolResult = { success: true, message: `Successfully ${action}ed ${amount} to/from ${category.name}. New balance: ${newAmount}.` };
              }
            }
          }
        } else if (call.name === 'generateChart') {
          const args = call.args as any;
          const rawType = String(args?.chartType || 'bar').toLowerCase();
          const chartType: 'bar' | 'line' | 'pie' =
            rawType === 'line' || rawType === 'pie' ? rawType : 'bar';
          const title = String(args?.title || 'Financial Chart').trim();
          const labels = Array.isArray(args?.labels) ? args.labels.map((l: any) => String(l)) : [];
          const rawValues = Array.isArray(args?.values) ? args.values.map((v: any) => Number(v)) : [];
          const rawDatasets = Array.isArray(args?.datasets) ? args.datasets : [];

          const datasets: { label: string; values: number[] }[] = [];
          for (const ds of rawDatasets) {
            if (ds && Array.isArray(ds.values)) {
              const dsValues = ds.values.slice(0, labels.length).map((v: any) => {
                const n = Number(v);
                return Number.isFinite(n) ? n : 0;
              });
              if (dsValues.length > 0) {
                datasets.push({
                  label: String(ds.label || 'Series'),
                  values: dsValues,
                });
              }
            }
          }

          const values: number[] = [];
          if (datasets.length > 0) {
            values.push(...datasets[0].values);
          } else {
            const count = Math.min(labels.length, rawValues.length);
            for (let i = 0; i < count; i++) {
              values.push(Number.isFinite(rawValues[i]) ? rawValues[i] : 0);
            }
          }

          const finalLabels = labels.slice(0, values.length);

          if (finalLabels.length === 0 || values.length === 0) {
            toolResult = { error: 'Cannot generate chart without valid labels and numeric values.' };
          } else {
            generatedChart = {
              chartType: datasets.length > 1 ? 'line' : chartType,
              title,
              labels: finalLabels,
              values,
              ...(datasets.length > 0 ? { datasets } : {}),
            };
            toolResult = {
              success: true,
              message: `Generated ${generatedChart.chartType} chart "${title}" with ${finalLabels.length} data points. It will be rendered directly in the chat UI.`,
            };
          }
        } else {
          toolResult = { error: `Unknown tool '${call.name}'.` };
        }

        functionResponses.push({
          functionResponse: {
            name: call.name,
            response: toolResult,
          },
        });
      }

      // Send all tool responses for this turn back to Gemini
      response = await chat.sendMessage({
        message: functionResponses,
      });
    }

    const replyText =
      response.text?.trim() ||
      (generatedChart
        ? `Here is the **${generatedChart.title}** chart.`
        : 'I processed your request, but could not generate a response. Please try asking again.');
    res.status(200).json({
      text: replyText,
      ...(generatedChart ? { chart: generatedChart } : {}),
    });
  } catch (error) {
    console.error('AI Chat Error:', error);
    res.status(500).json({ error: 'Failed to process chat request' });
  }
};

export const getSummary = async (req: Request, res: Response): Promise<void> => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(500).json({ error: 'GEMINI_API_KEY is not configured.' });
      return;
    }

    const categories = await Category.find();
    const logs = await TransactionLog.find().sort({ createdAt: -1 }).limit(10);
    const note = await NoteModel.findOne();

    const prompt = `
    You are a financial advisor. Please summarize the following financial data concisely, giving insights on where the user is spending most and overall health.
    The project currency is INR (₹/Rs) only. Always format your amounts using this currency.
    IMPORTANT: Always format your response using clean Markdown. Use headings, **bolding** for amounts or key terms, and bullet points. DO NOT use plain text blocks.
        
    Categories and balances: ${JSON.stringify(categories)}
    Recent transactions: ${JSON.stringify(logs)}
    User's current note/reminders: ${note ? note.content : 'None'}
    `;

    const chat = ai.chats.create({
      model: 'gemini-3.5-flash-lite',
      config: { temperature: 0.2 },
    });

    const response = await chat.sendMessage({ message: prompt });

    const summaryText =
      response.text?.trim() || 'Unable to generate a summary right now. Please try again.';
    res.status(200).json({ summary: summaryText });
  } catch (error) {
    console.error('AI Summary Error:', error);
    res.status(500).json({ error: 'Failed to generate summary' });
  }
};
