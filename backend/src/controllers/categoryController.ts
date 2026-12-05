import { Request, Response, NextFunction } from 'express';
import CategoryModel, { ICategory as ICat, ICategory } from '../models/categoriesModel.js';
import RecurringCategoryModel from '../models/recurringCategoriesModel.js';
import TransactionLogModel from '../models/transactionLogModel.js';
import NoteModel from '../models/notesModel.js';
import { Model } from 'mongoose';


interface CategoryInput {
    name: string;
    amount: number;
    isRepeat: boolean;
    isAddToSavings: boolean;
    isUsedForExpense: boolean;
}



interface UpdateCategoriesRequestBody {
    mode: 'permanent' | 'temporary';
    categories: CategoryInput[];
}

interface DeleteCategoriesRequestBody {
    names: string[];
}

interface UpdateSingleCategoryInput {
    name: string;
    amount: number;
    type: 'add' | 'subtract';
}

/**
 * Clears existing entries and initializes both Category and RecurringCategory collections.
 * Ensures "loan" category exists and names are unique.
 */
export async function initiateCategories(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const inputs: CategoryInput[] = req.body;

        if (!inputs.some((c) => c.name.toLowerCase() === 'loan' || !inputs.some((c) => c.name.toLowerCase() === 'savings'))) {
            res.status(400).json({ message: 'The "loan" or "savings" category is required.' });
            return;
        }

        const seen = new Set<string>();
        for (const cat of inputs) {
            const key = cat.name.trim().toLowerCase();
            if (seen.has(key)) {
                res.status(400).json({ message: `Duplicate category: ${cat.name}` });
                return;
            }
            seen.add(key);
        }

        await Promise.all([
            CategoryModel.deleteMany({}),
            RecurringCategoryModel.deleteMany({}),
            TransactionLogModel.deleteMany({}),
            NoteModel.deleteMany({}),

        ]);

        const docs = inputs.map((c) => {
            let isUsedForExpense = c.isUsedForExpense ?? true;
            let isAddToSavings = c.isAddToSavings ?? true;

            if (c.name.trim().toLowerCase() === 'loan') {
                isUsedForExpense = false;
                isAddToSavings = false;
            }
            if (c.name.trim().toLowerCase() === 'savings') isUsedForExpense = true;

            return {
                name: c.name.trim(),
                amount: c.amount,
                isAddToSavings: isAddToSavings,
                isUsedForExpense: isUsedForExpense
            };
        });

        const categories = await CategoryModel.insertMany(docs);

        // Log category creation
        for (const cat of categories) {
            await TransactionLogModel.create({
                categoryId: cat._id,
                categoryName: cat.name,
                changeType: 'add',
                changeAmount: cat.amount,
                previousAmount: 0,
                newAmount: cat.amount,
                transaction_note: 'Category created'
            });
        }

        const recurringDocs = docs.filter((c) => c.name.trim().toLowerCase() !== 'loan');
        const recurring = await RecurringCategoryModel.insertMany(recurringDocs);

        res.status(201).json({
            message: 'Categories initialized successfully.',
            count: categories.length,
        });
        return;
    } catch (err) {
        console.error('initiateCategories message:', err);
        res.status(500).json({
            message: 'Something went wrong!'
        })
        return;
    }
}

export async function addNewCategories(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const inputs: CategoryInput[] = req.body;

        if (!Array.isArray(inputs) || inputs.length === 0) {
            res.status(400).json({ message: 'Input must be a non-empty array' });
            return;
        }

        const categoryCount = await CategoryModel.countDocuments();
        const recurringCount = await RecurringCategoryModel.countDocuments();

        if (categoryCount === 0 || recurringCount === 0) {
            res.status(400).json({
                message:
                    'Categories not initialized yet. Please call initiateCategories API first.',
            });
            return;
        }

        const seen = new Set<string>();
        for (const cat of inputs) {
            const key = cat.name.trim().toLowerCase();
            if (seen.has(key)) {
                res.status(400).json({ message: `Duplicate category in input: ${cat.name}` });
            }
            seen.add(key);
        }

        const namesToCheck = inputs.map(c => c.name.trim());

        const regexQueries = namesToCheck.map(name => new RegExp(`^${name}$`, 'i'));

        const existingCategories = await CategoryModel.find({
            name: { $in: regexQueries },
        }).lean();

        const existingRecurring = await RecurringCategoryModel.find({
            name: { $in: regexQueries },
        }).lean();

        if (existingCategories.length > 0 || existingRecurring.length > 0) {
            const existingNames = [
                ...existingCategories.map(c => c.name),
                ...existingRecurring.map(c => c.name),
            ];
            res.status(400).json({
                message: `Categories already exist: ${[...new Set(existingNames)].join(', ')}`,
            });
            return;
        }

        const normalDocs = inputs
            .filter(c => !c.isRepeat)
            .map(c => {
                let isUsedForExpense = c.isUsedForExpense ?? true;
                let isAddToSavings = c.isAddToSavings ?? true;

                if (c.name.trim().toLowerCase() === 'loan') {
                    isUsedForExpense = false;
                    isAddToSavings = false;
                }
                if (c.name.trim().toLowerCase() === 'savings') isUsedForExpense = true;

                return {
                    name: c.name.trim(),
                    amount: c.amount,
                    isAddToSavings: isAddToSavings,
                    isUsedForExpense: isUsedForExpense
                };
            });

        const recurringDocs = inputs
            .filter(c => c.isRepeat)
            .map(c => {
                let isUsedForExpense = c.isUsedForExpense ?? true;
                let isAddToSavings = c.isAddToSavings ?? true;

                if (c.name.trim().toLowerCase() === 'loan') {
                    isUsedForExpense = false;
                    isAddToSavings = false;
                }
                if (c.name.trim().toLowerCase() === 'savings') isUsedForExpense = true;

                return {
                    name: c.name.trim(),
                    amount: c.amount,
                    isAddToSavings: isAddToSavings,
                    isUsedForExpense: isUsedForExpense
                };
            });

        const insertOps: Promise<any>[] = [];

        let insertedNormal: any[] = [];
        let insertedRecurring: any[] = [];

        if (normalDocs.length > 0) {
            const normal = await CategoryModel.insertMany(normalDocs);
            insertedNormal = normal;
        }
        if (recurringDocs.length > 0) {
            const recurring = await CategoryModel.insertMany(recurringDocs);
            await RecurringCategoryModel.insertMany(recurringDocs);
            insertedRecurring = recurring;
        }

        const allInserted = [...insertedNormal, ...insertedRecurring];
        for (const cat of allInserted) {
            await TransactionLogModel.create({
                categoryId: cat._id,
                categoryName: cat.name,
                changeType: 'add',
                changeAmount: cat.amount,
                previousAmount: 0,
                newAmount: cat.amount,
                transaction_note: 'Category created'
            });
        }

        res.status(201).json({
            message: 'New categories added successfully',
            count: inputs.length,
        });
        return;
    } catch (err) {
        console.error('addNewCategories message:', err);
        res.status(500).json({
            message: 'Something went wrong!'
        })
        return;
    }
}

export async function updateCategories(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const { mode, categories }: UpdateCategoriesRequestBody = req.body;

        if (!Array.isArray(categories) || categories.length === 0) {
            res.status(400).json({ message: 'Categories array is required and cannot be empty.' });
            return;
        }

        if (mode !== 'permanent' && mode !== 'temporary') {
            res.status(400).json({ message: 'Mode must be either "permanent" or "temporary".' });
            return;
        }

        const modelToUpdate = (mode === 'permanent'
            ? RecurringCategoryModel
            : CategoryModel) as Model<ICategory>;

        const seen = new Set<string>();
        for (const cat of categories) {
            const key = cat.name.trim().toLowerCase();
            if (seen.has(key)) {
                res.status(400).json({ message: `Duplicate category in input: ${cat.name}` });
                return;
            }
            seen.add(key);
        }

        const updatedDocs: (ICategory | null)[] = [];
        for (const cat of categories) {
            const existing = await modelToUpdate.findOne({ name: new RegExp(`^${cat.name.trim()}$`, 'i') });
            if (existing) {
                const previousAmount = existing.amount;
                const newAmount = cat.amount;
                const changeAmount = Math.abs(newAmount - previousAmount);
                const changeType = newAmount >= previousAmount ? 'add' : 'subtract';

                existing.amount = newAmount;

                if (cat.name.trim().toLowerCase() === 'loan') {
                    existing.isUsedForExpense = false;
                    existing.isAddToSavings = false;
                } else if (cat.name.trim().toLowerCase() === 'savings') {
                    existing.isUsedForExpense = true;
                } else if ('isUsedForExpense' in cat) {
                    existing.isUsedForExpense = cat.isUsedForExpense;
                }

                await existing.save();

                if (mode === 'permanent' && 'isRepeat' in cat) {
                    await RecurringCategoryModel.findOneAndUpdate(
                        { name: new RegExp(`^${cat.name.trim()}$`, 'i') },
                        { status: cat.isRepeat }
                    );
                }

                updatedDocs.push(existing);

                if (changeAmount !== 0) {
                    await TransactionLogModel.create({
                        categoryId: existing._id,
                        categoryName: existing.name,
                        changeType,
                        changeAmount,
                        previousAmount,
                        newAmount,
                        transaction_note: changeType === 'add'
                            ? `money added to ${existing.name} ${mode === 'permanent' ? ' (recurring)' : ''}`
                            : `money deducted from ${existing.name} ${mode === 'permanent' ? ' (recurring)' : ''}`
                    });
                }
            } else {
                updatedDocs.push(null);
            }
        }

        const notFound = categories
            .map((c, idx) => ({ cat: c, updated: updatedDocs[idx] }))
            .filter(({ updated }) => !updated)
            .map(({ cat }) => cat.name);

        if (notFound.length > 0) {
            res.status(404).json({
                message: `Categories not found for update: ${notFound.join(', ')}`,
            });
            return;
        }

        res.status(200).json({
            message: `Categories updated successfully in ${mode} mode.`,
            updatedCount: updatedDocs.length,
        });
    } catch (err) {
        console.error('updateCategories message:', err);
        res.status(500).json({
            message: 'Something went wrong!'
        });
    }
}
interface UpdateSingleCategoryInput {
    name: string;
    amount: number;
    type: 'add' | 'subtract';
    transaction_note?: string;
}

export async function updateSingleCategory(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const { name, amount, type }: UpdateSingleCategoryInput = req.body;

        if (!name || typeof amount !== 'number' || !['add', 'subtract'].includes(type)) {
            res.status(400).json({ message: 'Invalid input: name, amount, and type ("add" or "subtract") are required.' });
            return;
        }

        if (amount < 0) {
            res.status(400).json({ message: 'Amount must be non-negative.' });
            return;
        }

        const category = await CategoryModel.findOne({ name: new RegExp(`^${name.trim()}$`, 'i') });

        if (!category) {
            res.status(404).json({ message: `Category "${name}" not found.` });
            return;
        }

        const previousAmount = category.amount;
        let newAmount: number;

        if (type === 'add') {
            newAmount = previousAmount + amount;
        } else {
            newAmount = previousAmount - amount;
            if (newAmount < 0) {
                res.status(400).json({
                    message: `Subtraction would result in negative amount for category "${name}".`,
                });
                return;
            }
        }

        category.amount = newAmount;
        await category.save();

        const { transaction_note } = req.body;

        await TransactionLogModel.create({
            categoryId: category._id,
            categoryName: category.name,
            changeType: type,
            changeAmount: amount,
            previousAmount,
            newAmount,
            transaction_note: transaction_note || undefined
        });

        res.status(200).json({
            message: `Category "${name}" updated successfully.`,
            category: { name: category.name, amount: category.amount },
        });
        return;
    } catch (err) {
        console.error('updateSingleCategory message:', err);
        res.status(500).json({
            message: 'Something went wrong!'
        })
        return;
    }
}

/**
 * Fetches all categories from the CategoryModel.
 */
export async function getAllCategories(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const { type = '' } = req.query;

        const [categoriesCount, recurringCount] = await Promise.all([
            CategoryModel.countDocuments(),
            RecurringCategoryModel.countDocuments(),
        ]);

        if (categoriesCount === 0 && recurringCount === 0) {
            console.log('Initializing default categories...');

            const baseCategories = [
                { name: 'loan', amount: 0 },
                { name: 'savings', amount: 0 },
            ];

            const recurringCategories = [
                { name: 'savings', amount: 0 },
            ];

            await Promise.all([
                CategoryModel.insertMany(baseCategories),
                RecurringCategoryModel.insertMany(recurringCategories),
            ]);

            console.log('Default categories initialized.');
        }

        let categories = [];
        if (type === 'recurring') {
            categories = await RecurringCategoryModel.find().lean();
        } else {
            const rawCategories = await CategoryModel.find().lean();

            // Calculate trends for savings and loan (last 48 hours)
            const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);

            categories = await Promise.all(rawCategories.map(async (cat) => {
                const name = cat.name.toLowerCase();
                if (name === 'savings' || name === 'loan') {
                    const latestLog = await TransactionLogModel.findOne({
                        categoryName: cat.name,
                        createdAt: { $gte: twoDaysAgo }
                    })
                        .sort({ createdAt: -1 })
                        .lean();

                    if (latestLog) {
                        return {
                            ...cat,
                            trend: {
                                direction: latestLog.changeType === 'add' ? 'up' : 'down',
                                changeType: latestLog.changeType
                            }
                        };
                    }
                }
                return cat;
            }));
        }

        res.status(200).json({
            message: 'Fetched all categories successfully.',
            count: categories.length,
            categories,
        });
        return;
    } catch (err) {
        console.error('getAllCategories message:', err);
        res.status(500).json({
            message: 'Something went wrong!',
        });
        return;
    }
}

/**
 * Fetches paginated transaction logs.
 */
export async function getTransactionLogs(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const { page = 1, limit = 20 } = req.query;
        const skip = (Number(page) - 1) * Number(limit);

        const logs = await TransactionLogModel.find()
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(Number(limit))
            .lean();

        const total = await TransactionLogModel.countDocuments();

        res.status(200).json({
            message: 'Fetched logs successfully.',
            logs,
            pagination: {
                total,
                page: Number(page),
                limit: Number(limit),
                pages: Math.ceil(total / Number(limit))
            }
        });
    } catch (err) {
        console.error('getTransactionLogs error:', err);
        res.status(500).json({ message: 'Failed to fetch logs' });
    }
}

/**
 * Fetches graph data: daily savings/loan amounts from transaction logs.
 * Fills gaps between dates with the last known value (forward fill).
 * Does not backfill before the first transaction.
 */
export async function getGraphData(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const type = req.query.type === 'income_vs_expense' ? 'income_vs_expense' : 'savings_vs_loan';
        const granularity =
            req.query.granularity === 'monthly' || req.query.granularity === 'yearly'
                ? req.query.granularity
                : 'daily';

        const IST_OFFSET_MS = 330 * 60 * 1000;
        const toIstDate = (date: Date) => new Date(date.getTime() + IST_OFFSET_MS);

        const nowIst = toIstDate(new Date());
        const currentYear = nowIst.getUTCFullYear();
        const requestedYear = req.query.year ? Number(req.query.year) : currentYear;
        const selectedYear = Number.isFinite(requestedYear) ? requestedYear : currentYear;

        const defaultLimit = granularity === 'daily' ? 14 : granularity === 'monthly' ? 12 : 10;
        const page = Math.max(1, Number(req.query.page) || 1);
        const limit = Math.max(1, Math.min(100, Number(req.query.limit) || defaultLimit));

        const formatDdMmYyyy = (d: Date) => {
            const dd = String(d.getUTCDate()).padStart(2, '0');
            const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
            const yyyy = d.getUTCFullYear();
            return `${dd}/${mm}/${yyyy}`;
        };

        const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

        let logFilter: Record<string, any> = {};
        if (type === 'savings_vs_loan') {
            logFilter = { categoryName: { $regex: /^(savings|loan)$/i } };
        } else {
            const expenseCategories = await CategoryModel.find({ isUsedForExpense: { $ne: false } })
                .select('_id')
                .lean();
            const expenseCategoryIds = expenseCategories.map((c: any) => c._id);
            logFilter = { categoryId: { $in: expenseCategoryIds } };
        }

        const [allLogs, yearAgg] = await Promise.all([
            TransactionLogModel.find(logFilter)
                .sort({ createdAt: 1 })
                .select('categoryName changeType changeAmount newAmount createdAt')
                .lean(),
            TransactionLogModel.aggregate([
                {
                    $group: {
                        _id: {
                            $year: {
                                date: '$createdAt',
                                timezone: '+05:30',
                            },
                        },
                    },
                },
                { $sort: { _id: -1 } },
            ]),
        ]);

        const availableYears: number[] = yearAgg
            .map((y: any) => Number(y._id))
            .filter((y: number) => Number.isFinite(y));

        type Point = { label: string; fullLabel: string; series1: number; series2: number };
        const allPoints: Point[] = [];

        if (type === 'savings_vs_loan') {
            if (granularity === 'yearly') {
                const yearBalances = new Map<number, { savings?: number; loan?: number }>();
                for (const log of allLogs) {
                    const y = toIstDate(new Date(log.createdAt)).getUTCFullYear();
                    const entry = yearBalances.get(y) || {};
                    if (/^savings$/i.test(log.categoryName)) entry.savings = log.newAmount;
                    if (/^loan$/i.test(log.categoryName)) entry.loan = log.newAmount;
                    yearBalances.set(y, entry);
                }
                const sortedYears = Array.from(yearBalances.keys()).sort((a, b) => a - b);
                let lastSavings = 0;
                let lastLoan = 0;
                for (const y of sortedYears) {
                    const entry = yearBalances.get(y)!;
                    if (entry.savings !== undefined) lastSavings = entry.savings;
                    if (entry.loan !== undefined) lastLoan = entry.loan;
                    allPoints.push({
                        label: String(y),
                        fullLabel: String(y),
                        series1: lastSavings,
                        series2: lastLoan,
                    });
                }
            } else if (granularity === 'monthly') {
                let carrySavings = 0;
                let carryLoan = 0;
                const monthBalances = new Map<number, { savings?: number; loan?: number }>();
                let hasDataInYear = false;

                for (const log of allLogs) {
                    const d = toIstDate(new Date(log.createdAt));
                    const y = d.getUTCFullYear();
                    if (y < selectedYear) {
                        if (/^savings$/i.test(log.categoryName)) carrySavings = log.newAmount;
                        if (/^loan$/i.test(log.categoryName)) carryLoan = log.newAmount;
                    } else if (y === selectedYear) {
                        hasDataInYear = true;
                        const m = d.getUTCMonth();
                        const entry = monthBalances.get(m) || {};
                        if (/^savings$/i.test(log.categoryName)) entry.savings = log.newAmount;
                        if (/^loan$/i.test(log.categoryName)) entry.loan = log.newAmount;
                        monthBalances.set(m, entry);
                    }
                }

                if (hasDataInYear) {
                    const maxMonth = selectedYear === currentYear ? nowIst.getUTCMonth() : 11;
                    const firstMonth = Math.min(...Array.from(monthBalances.keys()));
                    let lastSavings = carrySavings;
                    let lastLoan = carryLoan;
                    for (let m = firstMonth; m <= maxMonth; m++) {
                        const entry = monthBalances.get(m);
                        if (entry?.savings !== undefined) lastSavings = entry.savings;
                        if (entry?.loan !== undefined) lastLoan = entry.loan;
                        allPoints.push({
                            label: monthNames[m],
                            fullLabel: `${monthNames[m]} ${selectedYear}`,
                            series1: lastSavings,
                            series2: lastLoan,
                        });
                    }
                }
            } else {
                // Daily: every single day from start to end in selectedYear
                let carrySavings = 0;
                let carryLoan = 0;
                const dayBalances = new Map<string, { savings?: number; loan?: number }>();
                let firstDayMs: number | null = null;

                for (const log of allLogs) {
                    const d = toIstDate(new Date(log.createdAt));
                    const y = d.getUTCFullYear();
                    if (y < selectedYear) {
                        if (/^savings$/i.test(log.categoryName)) carrySavings = log.newAmount;
                        if (/^loan$/i.test(log.categoryName)) carryLoan = log.newAmount;
                    } else if (y === selectedYear) {
                        const dayMs = Date.UTC(y, d.getUTCMonth(), d.getUTCDate());
                        if (firstDayMs === null || dayMs < firstDayMs) {
                            firstDayMs = dayMs;
                        }
                        const key = formatDdMmYyyy(new Date(dayMs));
                        const entry = dayBalances.get(key) || {};
                        if (/^savings$/i.test(log.categoryName)) entry.savings = log.newAmount;
                        if (/^loan$/i.test(log.categoryName)) entry.loan = log.newAmount;
                        dayBalances.set(key, entry);
                    }
                }

                if (firstDayMs !== null) {
                    const endMs =
                        selectedYear === currentYear
                            ? Date.UTC(currentYear, nowIst.getUTCMonth(), nowIst.getUTCDate())
                            : Date.UTC(selectedYear, 11, 31);

                    let curMs = firstDayMs;
                    const ONE_DAY_MS = 86400000;
                    let lastSavings = carrySavings;
                    let lastLoan = carryLoan;

                    while (curMs <= endMs) {
                        const cur = new Date(curMs);
                        const key = formatDdMmYyyy(cur);
                        const entry = dayBalances.get(key);
                        if (entry?.savings !== undefined) lastSavings = entry.savings;
                        if (entry?.loan !== undefined) lastLoan = entry.loan;
                        allPoints.push({
                            label: `${String(cur.getUTCDate()).padStart(2, '0')}/${String(cur.getUTCMonth() + 1).padStart(2, '0')}`,
                            fullLabel: key,
                            series1: lastSavings,
                            series2: lastLoan,
                        });
                        curMs += ONE_DAY_MS;
                    }
                }
            }
        } else {
            // income_vs_expense
            if (granularity === 'yearly') {
                const yearTotals = new Map<number, { income: number; expense: number }>();
                for (const log of allLogs) {
                    const y = toIstDate(new Date(log.createdAt)).getUTCFullYear();
                    const entry = yearTotals.get(y) || { income: 0, expense: 0 };
                    if (log.changeType === 'add') entry.income += log.changeAmount;
                    else entry.expense += log.changeAmount;
                    yearTotals.set(y, entry);
                }
                const sortedYears = Array.from(yearTotals.keys()).sort((a, b) => a - b);
                for (const y of sortedYears) {
                    const entry = yearTotals.get(y)!;
                    allPoints.push({
                        label: String(y),
                        fullLabel: String(y),
                        series1: entry.income,
                        series2: entry.expense,
                    });
                }
            } else if (granularity === 'monthly') {
                const monthTotals = new Map<number, { income: number; expense: number }>();
                for (const log of allLogs) {
                    const d = toIstDate(new Date(log.createdAt));
                    if (d.getUTCFullYear() === selectedYear) {
                        const m = d.getUTCMonth();
                        const entry = monthTotals.get(m) || { income: 0, expense: 0 };
                        if (log.changeType === 'add') entry.income += log.changeAmount;
                        else entry.expense += log.changeAmount;
                        monthTotals.set(m, entry);
                    }
                }
                if (monthTotals.size > 0) {
                    const maxMonth = selectedYear === currentYear ? nowIst.getUTCMonth() : 11;
                    const firstMonth = Math.min(...Array.from(monthTotals.keys()));
                    for (let m = firstMonth; m <= maxMonth; m++) {
                        const entry = monthTotals.get(m) || { income: 0, expense: 0 };
                        allPoints.push({
                            label: monthNames[m],
                            fullLabel: `${monthNames[m]} ${selectedYear}`,
                            series1: entry.income,
                            series2: entry.expense,
                        });
                    }
                }
            } else {
                // Daily: every single day from first transaction in selectedYear to endDate
                const dayTotals = new Map<string, { income: number; expense: number }>();
                let firstDayMs: number | null = null;

                for (const log of allLogs) {
                    const d = toIstDate(new Date(log.createdAt));
                    if (d.getUTCFullYear() === selectedYear) {
                        const dayMs = Date.UTC(selectedYear, d.getUTCMonth(), d.getUTCDate());
                        if (firstDayMs === null || dayMs < firstDayMs) {
                            firstDayMs = dayMs;
                        }
                        const key = formatDdMmYyyy(new Date(dayMs));
                        const entry = dayTotals.get(key) || { income: 0, expense: 0 };
                        if (log.changeType === 'add') entry.income += log.changeAmount;
                        else entry.expense += log.changeAmount;
                        dayTotals.set(key, entry);
                    }
                }

                if (firstDayMs !== null) {
                    const endMs =
                        selectedYear === currentYear
                            ? Date.UTC(currentYear, nowIst.getUTCMonth(), nowIst.getUTCDate())
                            : Date.UTC(selectedYear, 11, 31);

                    let curMs = firstDayMs;
                    const ONE_DAY_MS = 86400000;
                    while (curMs <= endMs) {
                        const cur = new Date(curMs);
                        const key = formatDdMmYyyy(cur);
                        const entry = dayTotals.get(key) || { income: 0, expense: 0 };
                        allPoints.push({
                            label: `${String(cur.getUTCDate()).padStart(2, '0')}/${String(cur.getUTCMonth() + 1).padStart(2, '0')}`,
                            fullLabel: key,
                            series1: entry.income,
                            series2: entry.expense,
                        });
                        curMs += ONE_DAY_MS;
                    }
                }
            }
        }

        // Paginate from the end (page 1 = most recent points)
        const totalPoints = allPoints.length;
        const totalPages = Math.max(1, Math.ceil(totalPoints / limit));
        const endIndex = Math.max(0, totalPoints - (page - 1) * limit);
        const startIndex = Math.max(0, endIndex - limit);
        const paginatedPoints = allPoints.slice(startIndex, endIndex);

        res.status(200).json({
            message: 'Graph data fetched.',
            type,
            granularity,
            year: selectedYear,
            availableYears,
            points: paginatedPoints,
            pagination: {
                page,
                limit,
                totalPoints,
                totalPages,
                hasMore: startIndex > 0,
            },
        });
    } catch (err) {
        console.error('getGraphData error:', err);
        res.status(500).json({ message: 'Failed to fetch graph data' });
    }
}

export async function payLoanAmount(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const { name, amount }: CategoryInput = req.body;

        if (!name || typeof name !== 'string') {
            res
                .status(400)
                .json({ message: 'Invalid input: "name" (string) is required.' });
            return;
        }
        if (typeof amount !== 'number' || isNaN(amount)) {
            res
                .status(400)
                .json({ message: 'Invalid input: "amount" (number) is required.' });
            return;
        }
        if (amount <= 0) {
            res
                .status(400)
                .json({ message: '"amount" must be greater than zero.' });
            return;
        }

        const category = await CategoryModel.findOne({
            name: new RegExp(`^${name.trim()}$`, 'i'),
        });
        if (!category) {
            res
                .status(404)
                .json({ message: `Category "${name}" not found.` });
            return;
        }

        const loanCat = await CategoryModel.findOne({
            name: new RegExp(`^loan$`, 'i'),
        });
        if (!loanCat) {
            res
                .status(500)
                .json({ message: 'Internal message: "loan" category missing.' });
            return;
        }

        if (category.amount < amount) {
            res.status(400).json({
                message: `Insufficient funds in "${category.name}". Current: ${category.amount}, requested: ${amount}.`,
            });
            return;
        }
        if (loanCat.amount < amount) {
            res.status(400).json({
                message: `Insufficient funds in "loan". Current: ${loanCat.amount}, requested: ${amount}.`,
            });
            return;
        }

        const prevCatAmount = category.amount;
        const prevLoanAmount = loanCat.amount;

        category.amount -= amount;
        loanCat.amount -= amount;

        await Promise.all([
            category.save(),
            loanCat.save(),
            TransactionLogModel.create({
                categoryId: category._id,
                categoryName: category.name,
                changeType: 'subtract',
                changeAmount: amount,
                previousAmount: prevCatAmount,
                newAmount: category.amount,
                transaction_note: `Paid loan from ${category.name}`
            }),
            TransactionLogModel.create({
                categoryId: loanCat._id,
                categoryName: loanCat.name,
                changeType: 'subtract',
                changeAmount: amount,
                previousAmount: prevLoanAmount,
                newAmount: loanCat.amount,
                transaction_note: `Loan payment received from ${category.name}`
            })
        ]);

        res.status(200).json({
            message: `Paid ${amount} from "${category.name}" and "loan" successfully.`,
            categories: [
                { name: category.name, amount: category.amount },
                { name: loanCat.name, amount: loanCat.amount },
            ],
        });
        return;
    } catch (err) {
        console.error('payLoanAmount message:', err);
        res.status(500).json({
            message: 'Something went wrong!'
        })
        return;
    }
}

export async function runMonthlyRollover(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const allCategories = await CategoryModel.find().lean();

        let totalToSave = 0;
        for (const cat of allCategories) {
            const name = cat.name.trim().toLowerCase();
            const isAddToSavings = cat.isAddToSavings || false;
            if (name !== 'loan' && name !== 'savings' && isAddToSavings) {
                totalToSave += cat.amount;
            }
        }

        const savingsCategory = await CategoryModel.findOneAndUpdate(
            { name: /^savings$/i },
            { $inc: { amount: totalToSave } },
            { new: true }
        );

        if (!savingsCategory) {
            console.warn('[Update] No "savings" category found to update.');
        } else {
            console.log(`[Update] Transferred ${totalToSave} to "savings". New amount: ${savingsCategory.amount}`);
        }

        await CategoryModel.updateMany(
            { name: { $nin: [/^savings$/i, /^loan$/i] } },
            { $set: { amount: 0 } }
        );
        console.log('[Update] Reset amounts of all categories except "savings" and "loan" to 0.');

        const recurringCats = await RecurringCategoryModel.find({ status: true }).lean();

        for (const rec of recurringCats) {
            const updated = await CategoryModel.findOneAndUpdate(
                { name: new RegExp(`^${rec.name.trim()}$`, 'i') },
                { $inc: { amount: rec.amount } },
                { new: true }
            );

            if (!updated) {
                console.warn(
                    `[Recurring Update] No matching category for "${rec.name}". Skipped.`
                );
            } else {
                console.log(
                    `[Recurring Update] "${rec.name}" increased by ${rec.amount}. New amount: ${updated.amount}`
                );
                await TransactionLogModel.create({
                    categoryId: updated._id,
                    categoryName: updated.name,
                    changeType: 'add',
                    changeAmount: rec.amount,
                    previousAmount: updated.amount - rec.amount,
                    newAmount: updated.amount,
                    transaction_note: 'Monthly recurring update'
                });
            }
        }
        res.status(200).json({
            message: "cron ran succesfully!"
        });
        return;
    } catch (err) {
        console.error('Error running monthly recurring update:', err);
        res.status(500).json({
            message: 'Something went wrong!'
        })
        return;
    }
}

export async function deleteCategory(
    req: Request<{}, {}, DeleteCategoriesRequestBody>,
    res: Response,
    next: NextFunction
) {
    try {
        const { names } = req.body;

        if (!Array.isArray(names) || names.length === 0) {
            res.status(400).json({ message: 'Invalid input: "names" must be a non-empty array of strings.' });
            return;
        }

        const lowerNames = names.map((n) => n.trim().toLowerCase()).filter(Boolean);

        if (lowerNames.length === 0) {
            res.status(400).json({ message: 'All category names are empty or invalid.' });
            return;
        }

        const protectedCats = ['loan', 'savings'];
        if (lowerNames.some((n) => protectedCats.includes(n))) {
            res.status(400).json({
                message: 'Cannot delete protected categories: "loan" or "savings".',
            });
            return;
        }

        const regexList = lowerNames.map((n) => new RegExp(`^${n}$`, 'i'));

        // Fetch category IDs before deleting to clean up logs
        const categoriesToDelete = await CategoryModel.find({ name: { $in: regexList } }).select('_id');
        const categoryIds = categoriesToDelete.map(c => c._id);

        const [deletedFromMain, deletedFromRecurring] = await Promise.all([
            CategoryModel.deleteMany({ name: { $in: regexList } }),
            RecurringCategoryModel.deleteMany({ name: { $in: regexList } }),
            TransactionLogModel.deleteMany({ categoryId: { $in: categoryIds } })
        ]);
        const totalDeleted = (deletedFromMain?.deletedCount || 0) + (deletedFromRecurring?.deletedCount || 0);

        if (totalDeleted === 0) {
            res.status(404).json({ message: 'No matching categories found to delete.' });
            return;
        }

        res.status(200).json({
            message: `Deleted ${totalDeleted} categories successfully.`,
            deletedFrom: {
                CategoryModel: deletedFromMain?.deletedCount || 0,
                RecurringCategoryModel: deletedFromRecurring?.deletedCount || 0,
            },
        });
        return;
    } catch (err) {
        console.error('deleteCategory message:', err);
        res.status(500).json({
            message: 'Something went wrong while deleting categories.',
        });
        return;
    }
}

export async function revertLatestTransaction(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const latestLog = await TransactionLogModel.findOne().sort({ createdAt: -1 });

        if (!latestLog) {
            res.status(404).json({ message: 'No transaction logs found to revert.' });
            return;
        }

        const category = await CategoryModel.findById(latestLog.categoryId);
        if (!category) {
            res.status(404).json({ message: 'Associated category not found.' });
            return;
        }

        category.amount = latestLog.previousAmount;
        await category.save();

        await TransactionLogModel.findByIdAndDelete(latestLog._id);

        res.status(200).json({
            message: `Reverted latest transaction for category "${category.name}".`,
            revertedTransaction: {
                category: category.name,
                revertedToAmount: category.amount,
                originalChange: {
                    type: latestLog.changeType,
                    amount: latestLog.changeAmount,
                    previousAmount: latestLog.previousAmount,
                    newAmount: latestLog.newAmount,
                },
            },
        });
    } catch (err) {
        console.error('revertLatestTransaction error:', err);
        res.status(500).json({ message: 'Something went wrong while reverting transaction.' });
    }
}

export const createOrUpdateNote = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        let { content } = req.body;

        if (!content || typeof content !== 'string' || !content.trim()) {
            content = " ";
        }

        const existingNote = await NoteModel.findOne();

        if (!existingNote) {
            const newNote = await NoteModel.create({ content });
            res.status(201).json({
                message: 'Note created successfully.',
                note: newNote,
            });
            return;
        }

        existingNote.content = content.trim();
        await existingNote.save();

        res.status(200).json({
            message: 'Note updated successfully.',
            note: existingNote,
        });
        return;
    } catch (err) {
        console.error('createOrUpdateNote error:', err);
        res.status(500).json({
            message: 'Something went wrong while creating or updating note.',
        });
        return;
    }
};

export const getNote = async (
    req: Request,
    res: Response,
    next: NextFunction
) => {
    try {
        const note = await NoteModel.findOne();

        if (!note) {
            res.status(200).json({ message: 'Note fetched successfully.' });
            return;
        }

        res.status(200).json({
            message: 'Note fetched successfully.',
            note,
        });
    } catch (err) {
        console.error('getNote error:', err);
        res.status(500).json({
            message: 'Something went wrong while fetching note.',
        });
        return;
    }
};

export async function borrowMoney(
    req: Request,
    res: Response,
    next: NextFunction
) {
    try {
        const { name, amount }: { name: string; amount: number } = req.body;

        if (!name || typeof name !== 'string') {
            res.status(400).json({ message: 'Invalid input: "name" (string) is required.' });
            return;
        }

        if (typeof amount !== 'number' || isNaN(amount)) {
            res.status(400).json({ message: 'Invalid input: "amount" (number) is required.' });
            return;
        }

        if (amount <= 0) {
            res.status(400).json({ message: '"amount" must be greater than zero.' });
            return;
        }

        const category = await CategoryModel.findOne({
            name: new RegExp(`^${name.trim()}$`, 'i'),
        });

        if (!category) {
            res.status(404).json({ message: `Category "${name}" not found.` });
            return;
        }

        const loanCat = await CategoryModel.findOne({
            name: /^loan$/i,
        });

        if (!loanCat) {
            res.status(500).json({ message: 'Internal error: "loan" category missing.' });
            return;
        }

        const prevCatAmount = category.amount;
        const prevLoanAmount = loanCat.amount;

        category.amount += amount;
        loanCat.amount += amount;

        await Promise.all([
            category.save(),
            loanCat.save(),
            TransactionLogModel.create({
                categoryId: category._id,
                categoryName: category.name,
                changeType: 'add',
                changeAmount: amount,
                previousAmount: prevCatAmount,
                newAmount: category.amount,
                transaction_note: `Borrowed money to ${category.name}`
            }),
            TransactionLogModel.create({
                categoryId: loanCat._id,
                categoryName: loanCat.name,
                changeType: 'add',
                changeAmount: amount,
                previousAmount: prevLoanAmount,
                newAmount: loanCat.amount,
                transaction_note: `Loan amount increased due to borrowing in ${category.name}`
            })
        ]);

        res.status(200).json({
            message: `Lent ${amount} to "${category.name}" and incremented "loan" by the same amount.`,
            categories: [
                { name: category.name, amount: category.amount },
                { name: loanCat.name, amount: loanCat.amount },
            ],
        });
        return;
    } catch (err) {
        console.error('lendMoney message:', err);
        res.status(500).json({ message: 'Something went wrong!' });
        return;
    }
}

