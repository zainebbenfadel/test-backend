// src/server.js
import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import authRoutes from './routes/authRoutes.js';
import adminRouter from './routes/admin.js'
import bookingsRouter from './routes/bookings.js';
import hostsRouter from './routes/hosts.js';
import hostPropertiesRouter from './routes/hostProperties.js';
import { uploadImages, uploadVideo, handleImageUpload, handleVideoUpload } from './controllers/uploadController.js';
import reviewsRouter from './routes/reviews.js';
import propertiesRouter from './routes/properties.js';
import guestRouter from './routes/guests.js';
import wishlistRoutes from './routes/wishlist.js';
import messageRoutes from './routes/messageRoutes.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// CORS configuration
app.use(cors({ 
  origin: process.env.CLIENT_URL || 'https://mabiti.onrender.com/', 
  credentials: true 
}));

// Increase payload size limits
app.use(express.json({ limit: '150mb' }));
app.use(express.urlencoded({ limit: '150mb', extended: true }));

// Serve static files
app.use('/uploads', express.static(path.join(__dirname, '../uploads')));

// Upload routes
app.post('/api/upload/property-images', uploadImages.array('images', 10), handleImageUpload);
app.post('/api/upload/property-video', uploadVideo.single('video'), handleVideoUpload);
app.post('/api/upload/profile-image', uploadImages.single('image'), async (req, res) => {
  try {
    if (!req.file) {
      return res.status(400).json({ error: 'No image uploaded' });
    }
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    const imageUrl = `${baseUrl}/uploads/properties/${req.file.filename}`;
    res.json({ success: true, imageUrl: imageUrl });
  } catch (error) {
    console.error('Profile image upload error:', error);
    res.status(500).json({ error: 'Failed to upload image' });
  }
});

// ========== ROUTES ==========
app.use('/api/auth', authRoutes);              // /api/auth/host/signup, /api/auth/host/login
app.use('/api/guests', guestRouter);           // /api/guests/signup, /api/guests/login
app.use('/api/hosts', hostsRouter);            // /api/hosts/signup, /api/hosts/login
app.use('/api/host/properties', hostPropertiesRouter);  // /api/host/properties
app.use('/api/properties', propertiesRouter);  // /api/properties
app.use('/api/bookings', bookingsRouter);      // /api/bookings
app.use('/api/reviews', reviewsRouter);        // /api/reviews
app.use('/api/admin', adminRouter);            // /api/admin
app.use('/api/wishlist', wishlistRoutes);      // /api/wishlist
app.use('/api/messages', messageRoutes);       // /api/messages

// Debug: Log all registered routes
console.log('\n📋 REGISTERED ROUTES:');
console.log('  ✅ /api/guests/signup');
console.log('  ✅ /api/guests/login');
console.log('  ✅ /api/hosts/signup');
console.log('  ✅ /api/hosts/login');
console.log('  ✅ /api/auth/host/signup');
console.log('  ✅ /api/auth/host/login');
console.log('  ✅ /api/host/properties');
console.log('  ✅ /api/properties');
console.log('  ✅ /api/bookings');
console.log('  ✅ /api/reviews');
console.log('  ✅ /api/admin');
console.log('  ✅ /api/wishlist');
console.log('  ✅ /api/messages');

// Health check
app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.get('/', (req, res) => { res.json({ message: 'API is running' }); });

app.listen(PORT, () => {
  console.log(`\n🚀 Server running on http://localhost:${PORT}\n`);
});