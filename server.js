const express = require('express');
const cors = require('cors');
const session = require('express-session');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const GitHubStrategy = require('passport-github2').Strategy;
require('dotenv').config();
const { GoogleGenAI } = require('@google/genai');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('./'));

// Session configuration
app.use(session({
    secret: process.env.SESSION_SECRET || 'fallback_secret_for_dev',
    resave: false,
    saveUninitialized: false,
    cookie: { secure: false } // Set to true if using HTTPS
}));

app.use(passport.initialize());
app.use(passport.session());

// Mock user serialization (in a real app, save to/from database)
passport.serializeUser((user, done) => {
    done(null, user);
});

passport.deserializeUser((obj, done) => {
    done(null, obj);
});

// Mock strategies that bypass real auth if keys are missing (so demo works)
// If keys are present, they will attempt real OAuth.
if (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET) {
    passport.use(new GoogleStrategy({
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL: "http://localhost:3000/auth/google/callback"
    }, (accessToken, refreshToken, profile, done) => {
        return done(null, profile);
    }));
}

if (process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET) {
    passport.use(new GitHubStrategy({
        clientID: process.env.GITHUB_CLIENT_ID,
        clientSecret: process.env.GITHUB_CLIENT_SECRET,
        callbackURL: "http://localhost:3000/auth/github/callback"
    }, (accessToken, refreshToken, profile, done) => {
        return done(null, profile);
    }));
}

// Auth Routes
app.get('/auth/google', (req, res, next) => {
    if(!process.env.GOOGLE_CLIENT_ID) {
        // Mock login if no keys
        req.login({ displayName: 'Demo Google User', provider: 'google' }, () => {
            res.redirect('/');
        });
    } else {
        passport.authenticate('google', { scope: ['profile', 'email'] })(req, res, next);
    }
});

app.get('/auth/google/callback', 
    passport.authenticate('google', { failureRedirect: '/' }),
    (req, res) => { res.redirect('/'); }
);

app.get('/auth/github', (req, res, next) => {
    if(!process.env.GITHUB_CLIENT_ID) {
        // Mock login if no keys
        req.login({ displayName: 'Demo GitHub User', provider: 'github' }, () => {
            res.redirect('/');
        });
    } else {
        passport.authenticate('github', { scope: ['user:email'] })(req, res, next);
    }
});

app.get('/auth/github/callback', 
    passport.authenticate('github', { failureRedirect: '/' }),
    (req, res) => { res.redirect('/'); }
);

// Get current user
app.get('/api/user', (req, res) => {
    res.json({ user: req.user || null });
});

app.post('/api/logout', (req, res) => {
    req.logout((err) => {
        if (err) return res.status(500).json({error: 'Logout failed'});
        res.json({ success: true });
    });
});



// Endpoint to handle chat messages
app.post('/api/chat', async (req, res) => {
    try {
        const { message, history = [] } = req.body;
        
        if (!message) {
            return res.status(400).json({ error: 'Message is required' });
        }

        if (!process.env.GEMINI_API_KEY) {
            return res.status(500).json({ error: 'Gemini API Key is missing. Please add it to .env file.' });
        }

        const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });

        const lowerMessage = message.toLowerCase();
        const isImageRequest = lowerMessage.startsWith("generate image") || 
                               lowerMessage.startsWith("create image") || 
                               lowerMessage.startsWith("generate an image") ||
                               lowerMessage.startsWith("create an image");

        if (isImageRequest) {
            // Clean up the prompt
            let prompt = lowerMessage
                .replace("generate image of", "")
                .replace("create image of", "")
                .replace("generate an image of", "")
                .replace("create an image of", "")
                .replace("generate image", "")
                .replace("create image", "")
                .trim();
                
            if (!prompt) prompt = "a beautiful random scene";

            const response = await ai.models.generateImages({
                model: 'imagen-3.0-generate-001',
                prompt: prompt,
                config: {
                    numberOfImages: 1,
                    outputMimeType: 'image/jpeg',
                }
            });

            const base64Image = response.generatedImages[0].image.imageBytes;
            return res.json({ 
                isImage: true, 
                imageBytes: base64Image,
                response: `Here is your generated image of: **${prompt}**`
            });
        }

        // Format history for Gemini SDK
        const contents = history.map(msg => ({
            role: msg.role === 'user' ? 'user' : 'model',
            parts: [{ text: msg.text }]
        }));
        
        contents.push({
            role: 'user',
            parts: [{ text: message }]
        });

        const response = await ai.models.generateContent({
            model: 'gemini-2.5-flash',
            contents: contents,
            config: {
                systemInstruction: "You are a helpful and friendly AI assistant. Use markdown for your responses to make them readable. You can answer all questions and provide helpful information."
            }
        });

        res.json({ response: response.text });

    } catch (error) {
        console.error('Server Error:', error);
        res.status(500).json({ error: error.message || 'Internal Server Error' });
    }
});

app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});
