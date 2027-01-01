const express = require('express');
const mongoose = require('mongoose');
const Poll = require('../models/Poll');
const createLimiter = require('../rateLimit');
const { castVote, isPollId } = require('../pollService');

const router = express.Router();

const createLimit = createLimiter({ windowMs: 60 * 60 * 1000, max: 20 });
const voteLimit = createLimiter({ windowMs: 60 * 1000, max: 60 });

const fail = (res, err) => {
  console.error(err);
  res.status(500).json({ message: 'Server error' });
};

// GET /api/polls — latest polls, newest first
router.get('/', async (req, res) => {
  try {
    const polls = await Poll.find().sort({ createdAt: -1 }).limit(100);
    res.json(polls);
  } catch (err) {
    fail(res, err);
  }
});

// POST /api/polls — create new poll
router.post('/', createLimit.middleware('You are creating polls too quickly. Try again later.'), async (req, res) => {
  try {
    const { question, options } = req.body;

    const cleanQuestion = typeof question === 'string' ? question.trim() : '';
    if (!cleanQuestion || cleanQuestion.length > 200) {
      return res.status(400).json({ message: 'Question is required (max 200 characters).' });
    }
    if (!Array.isArray(options) || options.length < 2 || options.length > 6) {
      return res.status(400).json({ message: 'A poll needs between 2 and 6 options.' });
    }

    const formattedOptions = [];
    for (const opt of options) {
      const raw = typeof opt === 'string' ? opt : opt && opt.text;
      const text = typeof raw === 'string' ? raw.trim() : '';
      if (!text || text.length > 100) {
        return res.status(400).json({ message: 'Each option needs text (max 100 characters).' });
      }
      formattedOptions.push({ text, votes: 0 });
    }

    const poll = await Poll.create({ question: cleanQuestion, options: formattedOptions });
    res.status(201).json(poll);
  } catch (err) {
    fail(res, err);
  }
});

// GET /api/polls/:id — get single poll
router.get('/:id', async (req, res) => {
  try {
    if (!isPollId(req.params.id)) return res.status(404).json({ message: 'Poll not found' });
    const poll = await Poll.findById(req.params.id);
    if (!poll) return res.status(404).json({ message: 'Poll not found' });
    res.json(poll);
  } catch (err) {
    fail(res, err);
  }
});

// POST /api/polls/:id/vote — submit a vote (also pushes the update to live viewers)
router.post('/:id/vote', voteLimit.middleware(), async (req, res) => {
  try {
    const { optionIndex, voterId } = req.body;
    const result = await castVote(req.params.id, optionIndex, voterId);
    if (!result.poll) return res.status(result.status).json({ message: result.message });

    const io = req.app.get('io');
    if (io) io.to(req.params.id).emit('pollUpdated', result.poll);

    res.json(result.poll);
  } catch (err) {
    fail(res, err);
  }
});

module.exports = router;
