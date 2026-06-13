// src/routes/properties.js
import express from 'express';
import supabase from '../supabase.js';

const router = express.Router();

// Get all properties
router.get('/', async (req, res) => {
  console.log('📋 GET /api/properties - Fetching all properties');
  
  try {
    const { data: properties, error } = await supabase
      .from('property')
      .select(`
        *,
        reviews (
          rating,
          comment,
          created_at
        ),
        offers (
          price_per_night,
          images,
          videos
        )
      `);

    if (error) {
      console.error('Error fetching properties:', error);
      return res.status(500).json({ error: error.message });
    }

    if (!properties || properties.length === 0) {
      return res.json([]);
    }

    // Get all host IDs to fetch user info separately
    const hostIds = [...new Set(properties.map(p => p.host_id).filter(Boolean))];
    
    let hostUsers = {};
    if (hostIds.length > 0) {
      const { data: users, error: usersError } = await supabase
        .from('users')
        .select('user_id, full_name, email, profile_image, num_tele')
        .in('user_id', hostIds);
      
      if (!usersError && users) {
        hostUsers = Object.fromEntries(users.map(u => [u.user_id, u]));
      }
    }

    // Transform properties
    const propertiesWithDetails = properties.map(property => {
      const avgRating = property.reviews?.length > 0
        ? property.reviews.reduce((sum, r) => sum + (r.rating || 0), 0) / property.reviews.length
        : 0;
      
      const firstOffer = property.offers?.[0];
      
      return {
        ...property,
        price: firstOffer?.price_per_night || 0,
        img: firstOffer?.images || property.img || [],
        video: firstOffer?.videos || property.video || null,
        avgRating: parseFloat(avgRating.toFixed(1)),
        reviewCount: property.reviews?.length || 0,
        host: {
          host_id: property.host_id,
          users: hostUsers[property.host_id] || null
        }
      };
    });

    console.log(`✅ Found ${propertiesWithDetails.length} properties`);
    res.json(propertiesWithDetails);
    
  } catch (err) {
    console.error('Unexpected error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Get single property by ID
router.get('/:id', async (req, res) => {
  const { id } = req.params;
  console.log('🔍 GET /api/properties/:id - Fetching property with ID:', id);
  
  try {
    const { data: property, error } = await supabase
      .from('property')
      .select(`
        *,
        reviews (
          review_id,
          guest_id,
          rating,
          comment,
          created_at
        ),
        offers (
          offer_id,
          price_per_night,
          status,
          images,
          videos
        )
      `)
      .eq('property_id', id)
      .single();

    if (error) {
      console.error('Database error:', error);
      if (error.code === 'PGRST116') {
        return res.status(404).json({ error: 'Property not found' });
      }
      return res.status(500).json({ error: error.message });
    }

    if (!property) {
      return res.status(404).json({ error: 'Property not found' });
    }

    console.log('✅ Property found:', property.title);

    // Fetch host user information separately
    let hostUser = null;
    if (property.host_id) {
      const { data: userData, error: userError } = await supabase
        .from('users')
        .select('user_id, full_name, email, profile_image, num_tele')
        .eq('user_id', property.host_id)
        .single();
      
      if (!userError && userData) {
        hostUser = userData;
      }
    }

    // Get host verification info
    let hostInfo = null;
    if (property.host_id) {
      const { data: hostData, error: hostError } = await supabase
        .from('host')
        .select('is_verified, years_since_beginning')
        .eq('host_id', property.host_id)
        .single();
      
      if (!hostError && hostData) {
        hostInfo = hostData;
      }
    }

    // Calculate average rating
    const avgRating = property.reviews?.length > 0
      ? property.reviews.reduce((sum, r) => sum + (r.rating || 0), 0) / property.reviews.length
      : 0;

    const firstOffer = property.offers?.[0];

    const transformedProperty = {
      ...property,
      price: firstOffer?.price_per_night || 0,
      img: firstOffer?.images || property.img || [],
      video: firstOffer?.videos || property.video || null,
      avgRating: parseFloat(avgRating.toFixed(1)),
      reviewCount: property.reviews?.length || 0,
      reviews: property.reviews || [],
      host: {
        host_id: property.host_id,
        is_verified: hostInfo?.is_verified || false,
        years_since_beginning: hostInfo?.years_since_beginning || 1,
        users: hostUser
      }
    };

    res.json(transformedProperty);
    
  } catch (err) {
    console.error('Unexpected error:', err);
    res.status(500).json({ error: 'Internal server error: ' + err.message });
  }
});

// Test route
router.get('/test/route', (req, res) => {
  res.json({ message: 'Properties router is working!' });
});

export default router;