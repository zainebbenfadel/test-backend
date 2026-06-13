// src/routes/hostProperties.js
import express from 'express'
import supabase from '../supabase.js'

const router = express.Router()

// GET all properties for a host
router.get('/', async (req, res) => {
  const { host_id } = req.query

  if (!host_id) return res.status(400).json({ error: 'host_id required' })

  console.log('🔍 Fetching properties for host:', host_id)

  // Get all properties
  const { data: properties, error: propError } = await supabase
    .from('property')
    .select('*')
    .eq('host_id', host_id)

  if (propError) {
    console.error('Property fetch error:', propError)
    return res.status(500).json({ error: propError.message })
  }

  if (!properties || properties.length === 0) {
    return res.json([])
  }

  const propertyIds = properties.map(p => p.property_id)

  // Get all offers for these properties
  const { data: offers, error: offerError } = await supabase
    .from('offers')
    .select('*')
    .in('property_id', propertyIds)

  if (offerError) {
    console.error('Offers fetch error:', offerError)
    return res.status(500).json({ error: offerError.message })
  }

  // Create a map of property_id to offer
  const offerMap = {}
  if (offers) {
    offers.forEach(offer => {
      offerMap[offer.property_id] = offer
    })
  }

  // Combine property and offer data - ALWAYS use price from offers
  const result = properties.map(property => {
    const offer = offerMap[property.property_id]
    return {
      ...property,
      price: offer?.price_per_night || 0,
      offer_id: offer?.offer_id || null,
      offers: offer ? [offer] : []
    }
  })

  console.log('Returning properties with prices:', result.map(p => ({ title: p.title, price: p.price, google_maps_url: p.google_maps_url })))
  res.json(result)
})

// POST add a new property
router.post('/', async (req, res) => {
  const { 
    host_id, 
    title, 
    location, 
    google_maps_url,
    wilaya,
    description, 
    voyageurs,
    chambres,
    salle_de_bain,
    surface,
    price_per_night,
    img,
    video,
    tags,
    badge,
    category,
    rental_type
  } = req.body

  console.log('📝 Adding property for host:', host_id)
  console.log('Property data:', { title, location, google_maps_url, price_per_night })

  if (!host_id || !title || !location || !price_per_night) {
    return res.status(400).json({ error: 'host_id, title, location, price_per_night are required' })
  }

  try {
    // First insert into property table
    const { data: property, error: propError } = await supabase
      .from('property')
      .insert({
        host_id,
        title,
        location,
        google_maps_url: google_maps_url || null,
        wilaya: wilaya || null,
        description: description || null,
        voyageurs: voyageurs ? parseInt(voyageurs) : null,
        chambres: chambres ? parseInt(chambres) : null,
        salle_de_bain: salle_de_bain ? parseInt(salle_de_bain) : null,
        surface: surface || null,
        price: parseFloat(price_per_night),
        img: Array.isArray(img) ? img : (img ? [img] : null),
        video: video || null,
        tags: tags || null,
        badge: badge || null,
        category: category || null,
        rental_type: rental_type || 'day',
        status: 'pending'
      })
      .select()
      .single()

    if (propError) {
      console.error('Property insert error:', propError)
      return res.status(500).json({ error: propError.message })
    }

    console.log('✅ Property created:', property.property_id)
    console.log('Price saved to property table:', property.price)

    // Then insert into offers table
    const { data: offer, error: offerError } = await supabase
      .from('offers')
      .insert({
        property_id: property.property_id,
        title: title,
        description: description || null,
        location: location,
        price_per_night: parseFloat(price_per_night),
        images: Array.isArray(img) ? img : (img ? [img] : null),
        videos: video || null,
        status: 'active'
      })
      .select()
      .single()

    if (offerError) {
      console.error('Offer insert error:', offerError)
      // Rollback property insert
      await supabase.from('property').delete().eq('property_id', property.property_id)
      return res.status(500).json({ error: offerError.message })
    }

    console.log('✅ Offer created with price_per_night:', offer.price_per_night)

    res.status(201).json({ 
      property: { ...property, price: price_per_night }, 
      offer 
    })

  } catch (err) {
    console.error('Unexpected error:', err)
    res.status(500).json({ error: err.message })
  }
})

// PUT update a property and its offers
router.put('/:id', async (req, res) => {
  const { 
    host_id, 
    title, 
    location,
    google_maps_url,
    wilaya,
    description, 
    price_per_night,
    img, 
    video,
    voyageurs,
    chambres,
    salle_de_bain,
    surface,
    tags,
    badge,
    category,
    rental_type
  } = req.body

  if (!host_id) return res.status(400).json({ error: 'host_id required' })

  // Get the property to check ownership
  const { data: existingProperty, error: checkError } = await supabase
    .from('property')
    .select('host_id, property_id')
    .eq('property_id', req.params.id)
    .single()

  if (checkError || !existingProperty || existingProperty.host_id !== host_id) {
    return res.status(403).json({ error: 'Not your property' })
  }

  try {
    // Update property table
    const { error: propError } = await supabase
      .from('property')
      .update({
        title,
        location,
        google_maps_url: google_maps_url || null,
        wilaya,
        description,
        voyageurs: voyageurs ? parseInt(voyageurs) : null,
        chambres: chambres ? parseInt(chambres) : null,
        salle_de_bain: salle_de_bain ? parseInt(salle_de_bain) : null,
        surface,
        price: parseFloat(price_per_night),
        img: Array.isArray(img) ? img : (img ? [img] : null),
        video: video || null,
        tags: tags || null,
        badge: badge || null,
        category: category || null,
        rental_type: rental_type || 'day'
      })
      .eq('property_id', req.params.id)

    if (propError) {
      console.error('Property update error:', propError)
      return res.status(500).json({ error: propError.message })
    }

    // Update offers table
    const { error: offerError } = await supabase
      .from('offers')
      .update({
        title,
        description,
        location,
        price_per_night: parseFloat(price_per_night),
        images: Array.isArray(img) ? img : (img ? [img] : null),
        videos: video || null
      })
      .eq('property_id', req.params.id)

    if (offerError) {
      console.error('Offer update error:', offerError)
      return res.status(500).json({ error: offerError.message })
    }

    res.json({ success: true })

  } catch (err) {
    console.error('Update error:', err)
    res.status(500).json({ error: err.message })
  }
})

// GET a single property by ID
router.get('/:id', async (req, res) => {
  const { host_id } = req.query
  const { id } = req.params

  if (!host_id) return res.status(400).json({ error: 'host_id required' })

  try {
    const { data: property, error: propError } = await supabase
      .from('property')
      .select('*')
      .eq('property_id', id)
      .eq('host_id', host_id)
      .single()

    if (propError) {
      console.error('Property fetch error:', propError)
      return res.status(404).json({ error: 'Property not found' })
    }

    const { data: offers, error: offerError } = await supabase
      .from('offers')
      .select('*')
      .eq('property_id', id)

    if (offerError) {
      console.error('Offers fetch error:', offerError)
    }

    // Get price from first offer
    const firstOffer = offers?.[0]
    res.json({ 
      ...property, 
      price: firstOffer?.price_per_night || 0,
      offers: offers || [] 
    })

  } catch (err) {
    console.error('Error:', err)
    res.status(500).json({ error: err.message })
  }
})

// DELETE a property
router.delete('/:id', async (req, res) => {
  const { host_id } = req.query

  const { data: existing, error: checkError } = await supabase
    .from('property')
    .select('host_id')
    .eq('property_id', req.params.id)
    .single()

  if (checkError || !existing || existing.host_id !== host_id) {
    return res.status(403).json({ error: 'Not your property' })
  }

  try {
    // Delete offers first (foreign key constraint)
    await supabase
      .from('offers')
      .delete()
      .eq('property_id', req.params.id)

    // Then delete property
    const { error } = await supabase
      .from('property')
      .delete()
      .eq('property_id', req.params.id)

    if (error) {
      console.error('Delete error:', error)
      return res.status(500).json({ error: error.message })
    }

    res.json({ success: true })

  } catch (err) {
    console.error('Delete error:', err)
    res.status(500).json({ error: err.message })
  }
})

export default router