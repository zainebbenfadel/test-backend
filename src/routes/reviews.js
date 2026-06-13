// src/routes/reviews.js
import express from 'express';
import supabase from '../supabase.js';

const router = express.Router();

// Get reviews for a specific property
router.get('/properties/:propertyId/reviews', async (req, res) => {
  const { propertyId } = req.params;

  try {
    const { data: reviewsData, error: reviewsError } = await supabase
      .from('reviews')
      .select('*')
      .eq('property_id', propertyId)
      .order('created_at', { ascending: false });

    if (reviewsError) {
      console.error('Error fetching reviews:', reviewsError);
      return res.status(500).json({ error: reviewsError.message });
    }

    if (!reviewsData || reviewsData.length === 0) {
      return res.json({ reviews: [] });
    }

    const guestIds = [...new Set(reviewsData.map(review => review.guest_id).filter(id => id))];
    
    let usersData = [];
    if (guestIds.length > 0) {
      const { data: users, error: usersError } = await supabase
        .from('users')
        .select('user_id, full_name, email')
        .in('user_id', guestIds);
      
      if (!usersError && users) {
        usersData = users;
      }
    }

    const userMap = new Map();
    usersData.forEach(user => {
      userMap.set(user.user_id, user);
    });

    const formattedReviews = reviewsData.map(review => {
      const user = userMap.get(review.guest_id);
      return {
        review_id: review.review_id,
        property_id: review.property_id,
        user_id: review.guest_id,
        rating: review.rating,
        comment: review.comment,
        created_at: review.created_at,
        user_name: user?.full_name || `Guest ${review.guest_id?.slice(0, 8)}`,
        user_email: user?.email
      };
    });

    res.json({ reviews: formattedReviews });
    
  } catch (err) {
    console.error('Unexpected error:', err);
    res.status(500).json({ error: 'Internal server error: ' + err.message });
  }
});

// Get average rating for a property
router.get('/properties/:propertyId/reviews/average', async (req, res) => {
  const { propertyId } = req.params;

  try {
    const { data, error } = await supabase
      .from('reviews')
      .select('rating')
      .eq('property_id', propertyId);

    if (error) {
      console.error('Error calculating average:', error);
      return res.status(500).json({ error: error.message });
    }

    const average = data?.length > 0 
      ? data.reduce((sum, r) => sum + r.rating, 0) / data.length 
      : 0;
    
    res.json({ 
      averageRating: parseFloat(average.toFixed(1)),
      reviewCount: data?.length || 0
    });
  } catch (err) {
    console.error('Unexpected error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// Create a review
router.post('/', async (req, res) => {
  const { property_id, guest_id, rating, comment } = req.body;

  if (!property_id || !guest_id || !rating || !comment) {
    return res.status(400).json({ 
      error: 'Missing required fields: property_id, guest_id, rating, comment' 
    });
  }

  if (rating < 1 || rating > 5) {
    return res.status(400).json({ error: 'Rating must be between 1 and 5' });
  }

  try {
    const { data: existing, error: checkError } = await supabase
      .from('reviews')
      .select('review_id')
      .eq('property_id', property_id)
      .eq('guest_id', guest_id)
      .maybeSingle();

    if (existing) {
      return res.status(400).json({ error: 'You have already reviewed this property' });
    }

    const { data, error } = await supabase
      .from('reviews')
      .insert([{ 
        property_id: property_id,
        guest_id: guest_id,
        rating: rating,
        comment: comment,
        created_at: new Date().toISOString()
      }])
      .select()
      .single();

    if (error) {
      console.error('Error inserting review:', error);
      return res.status(500).json({ error: error.message });
    }

    res.status(201).json(data);
  } catch (err) {
    console.error('Unexpected error:', err);
    res.status(500).json({ error: 'Internal server error: ' + err.message });
  }
});

// Delete a review
router.delete('/:reviewId', async (req, res) => {
  const { reviewId } = req.params;

  try {
    const { error } = await supabase
      .from('reviews')
      .delete()
      .eq('review_id', reviewId);

    if (error) {
      console.error('Error deleting review:', error);
      return res.status(500).json({ error: error.message });
    }

    res.json({ message: 'Review deleted successfully' });
  } catch (err) {
    console.error('Unexpected error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;