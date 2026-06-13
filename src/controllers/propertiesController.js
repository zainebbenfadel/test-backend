// src/controllers/propertiesController.js
import supabase from '../supabase.js';

export const getProperties = async (req, res) => {
  const { data, error } = await supabase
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
      host:host_id (
        is_verified,
        years_since_beginning,
        users:host_id (
          user_id,
          full_name,
          email,
          profile_image
        )
      ),
      offers (
        offer_id,
        price_per_night,
        status,
        images,
        videos
      )
    `);

  if (error) {
    console.error('Error fetching properties:', error);
    return res.status(500).json({ error: error.message });
  }
  
  // Transform data to include price from offers
  const transformedData = (data || []).map(property => {
    const firstOffer = property.offers?.[0];
    const avgRating = property.reviews?.length > 0 
      ? property.reviews.reduce((sum, r) => sum + (r.rating || 0), 0) / property.reviews.length 
      : 0;
    
    return {
      ...property,
      price: firstOffer?.price_per_night || 0,
      img: firstOffer?.images || property.img || [],
      video: firstOffer?.videos || property.video || null,
      avgRating: parseFloat(avgRating.toFixed(1)),
      reviewCount: property.reviews?.length || 0
    };
  });
  
  res.json(transformedData);
};

export const getPropertyById = async (req, res) => {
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
        host:host_id (
          is_verified,
          years_since_beginning,
          users:host_id (
            user_id,
            full_name,
            email,
            profile_image,
            num_tele
          )
        ),
        offers (
          offer_id,
          price_per_night,
          status,
          images,
          videos
        )
      `)
      .eq('property_id', req.params.id)
      .single();

    if (error) {
      console.error('Error fetching property:', error);
      return res.status(404).json({ error: 'Property not found' });
    }

    // Transform data
    const firstOffer = property.offers?.[0];
    const avgRating = property.reviews?.length > 0 
      ? property.reviews.reduce((sum, r) => sum + (r.rating || 0), 0) / property.reviews.length 
      : 0;

    const transformedProperty = {
      ...property,
      price: firstOffer?.price_per_night || 0,
      img: firstOffer?.images || property.img || [],
      video: firstOffer?.videos || property.video || null,
      avgRating: parseFloat(avgRating.toFixed(1)),
      reviewCount: property.reviews?.length || 0
    };

    res.json(transformedProperty);
  } catch (err) {
    console.error('Unexpected error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
};

export const getAllOffers = async (req, res) => {
  const { data, error } = await supabase
    .from('offers')
    .select(`
      *,
      property (
        title,
        description,
        location,
        host_id
      )
    `);

  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
};