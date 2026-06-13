// src/controllers/bookingController.js
import supabase from '../supabase.js';

// GET /api/bookings/guest/:guestId
// GET /api/bookings/guest/:guestId
export const getBookingsByGuest = async (req, res) => {
  const { guestId } = req.params;
  console.log('🔍 Fetching bookings for guest:', guestId);
  
  try {
    const { data, error } = await supabase
      .from('bookings')
      .select(`
        *,
        offers:offer_id (
          offer_id,
          title,
          price_per_night,
          location,
          property_id,
          images,
          videos
        )
      `)
      .eq('guest_id', guestId)
      .order('created_at', { ascending: false });

    if (error) {
      console.error('Error fetching guest bookings:', error);
      return res.status(500).json({ error: error.message });
    }

    // Transform the data to include property_id at the root level
    const transformedBookings = (data || []).map(booking => {
      return {
        ...booking,
        property_id: booking.offers?.property_id,  // ✅ Add property_id to root
        property: {
          ...booking.offers,
          title: booking.offers?.title,
          location: booking.offers?.location,
          images: booking.offers?.images || [],
        }
      };
    });

    console.log(`✅ Found ${transformedBookings.length} bookings for guest`);
    console.log('First booking:', transformedBookings[0]); // Debug log
    res.json(transformedBookings);
  } catch (err) {
    console.error('Error in getBookingsByGuest:', err);
    res.status(500).json({ error: err.message });
  }
};

// GET /api/bookings/host/:hostId
export const getBookingsByHost = async (req, res) => {
  const { hostId } = req.params
  console.log(`🔹 GET /api/bookings/host/${hostId}`)

  // Get all properties owned by this host
  const { data: properties, error: propError } = await supabase
    .from('property')
    .select('property_id, title, location, img')
    .eq('host_id', hostId)

  if (propError) {
    console.error('❌ Properties fetch error:', propError)
    return res.status(500).json({ error: propError.message })
  }

  if (!properties || properties.length === 0) {
    return res.json([])
  }

  const propertyIds = properties.map(p => p.property_id)
  const propertyMap = Object.fromEntries(properties.map(p => [p.property_id, { title: p.title, img: p.img }]))

  // Get offers for these properties
  const { data: offers, error: offersErr } = await supabase
    .from('offers')
    .select('offer_id, property_id, title, location, price_per_night, images')
    .in('property_id', propertyIds)

  if (offersErr) {
    console.error('❌ Offers fetch error:', offersErr)
    return res.status(500).json({ error: offersErr.message })
  }

  const offerIds = offers.map(o => o.offer_id)
  const offerMap = Object.fromEntries(offers.map(o => [o.offer_id, { 
    title: o.title, 
    property_id: o.property_id,
    property_title: propertyMap[o.property_id]?.title,
    property_img: propertyMap[o.property_id]?.img
  }]))

  const { data: bookings, error: bkErr } = await supabase
    .from('bookings')
    .select('*')
    .in('offer_id', offerIds)
    .order('created_at', { ascending: false })

  if (bkErr) {
    console.error('❌ Bookings fetch error:', bkErr)
    return res.status(500).json({ error: bkErr.message })
  }

  const guestIds = [...new Set((bookings || []).map(b => b.guest_id).filter(Boolean))]
  let guestMap = {}

  if (guestIds.length > 0) {
    const { data: users, error: uErr } = await supabase
      .from('users')
      .select('user_id, full_name, email, num_tele')
      .in('user_id', guestIds)

    if (!uErr && users) {
      guestMap = Object.fromEntries(users.map(u => [u.user_id, u]))
    }
  }

  const enriched = (bookings || []).map(b => {
    const offerInfo = offerMap[b.offer_id] || {};
    const propertyInfo = propertyMap[offerInfo.property_id] || {};
    
    return {
      booking_id: b.booking_id,
      arrival: b.arrival,
      departure: b.departure,
      travelers: b.travelers,
      total_price: b.total_price,
      status: b.status,
      created_at: b.created_at,
      offer_id: b.offer_id,
      property_id: offerInfo.property_id,
      property_name: offerInfo.property_title || offerInfo.title || '—',
      property_img: propertyInfo.img || [],
      guest: guestMap[b.guest_id] || null,
      guest_name: guestMap[b.guest_id]?.full_name || 'Voyageur',
      guest_email: guestMap[b.guest_id]?.email || '',
      guest_phone: guestMap[b.guest_id]?.num_tele || ''
    }
  })

  res.json(enriched)
}

// POST /api/bookings - WITH DUPLICATE CHECK
export const createBooking = async (req, res) => {
  const { guest_id, offer_id, arrival, departure, travelers, total_price, status } = req.body

  if (!guest_id || !offer_id || !arrival || !departure || !total_price) {
    return res.status(400).json({ error: 'Champs requis manquants' })
  }

  // Check if guest already has a booking for the same offer with overlapping dates
  const { data: guestConflict, error: guestConflictErr } = await supabase
    .from('bookings')
    .select('booking_id, arrival, departure, status')
    .eq('guest_id', guest_id)
    .eq('offer_id', offer_id)
    .in('status', ['pending', 'confirmed'])
    .or(`and(arrival.lte.${departure},departure.gte.${arrival})`)

  if (guestConflictErr) {
    return res.status(500).json({ error: guestConflictErr.message })
  }

  if (guestConflict && guestConflict.length > 0) {
    return res.status(409).json({ 
      error: 'Vous avez déjà une réservation pour cette propriété pendant cette période.',
      conflict: {
        arrival: guestConflict[0].arrival,
        departure: guestConflict[0].departure,
        status: guestConflict[0].status
      }
    })
  }

  // Check for confirmed bookings that overlap with requested dates (from other guests)
  const { data: conflicts, error: conflictErr } = await supabase
    .from('bookings')
    .select('booking_id, arrival, departure, status')
    .eq('offer_id', offer_id)
    .eq('status', 'confirmed')
    .or(`and(arrival.lte.${departure},departure.gte.${arrival})`)

  if (conflictErr) {
    return res.status(500).json({ error: conflictErr.message })
  }

  if (conflicts && conflicts.length > 0) {
    return res.status(409).json({ 
      error: 'Cette propriété est déjà réservée pour cette période.',
      conflict: {
        arrival: conflicts[0].arrival,
        departure: conflicts[0].departure
      }
    })
  }

  const { data, error } = await supabase
    .from('bookings')
    .insert([{ 
      guest_id, 
      offer_id, 
      arrival, 
      departure, 
      travelers, 
      total_price, 
      status: status || 'pending', 
      created_at: new Date()
    }])
    .select()
    .single()

  if (error) return res.status(500).json({ error: error.message })
  res.status(201).json(data)
}

// Rest of your controller functions...
export const updateBookingStatus = async (req, res) => {
  const { status } = req.body
  const { id } = req.params

  const VALID = ['pending', 'confirmed', 'cancelled', 'completed']
  if (!VALID.includes(status)) {
    return res.status(400).json({ error: `Statut invalide. Valeurs acceptées : ${VALID.join(', ')}` })
  }

  const { data, error } = await supabase
    .from('bookings')
    .update({ status })
    .eq('booking_id', id)
    .select()
    .single()

  if (error) return res.status(500).json({ error: error.message })
  
  res.json({ 
    success: true, 
    booking: data,
    message: `Réservation ${status === 'confirmed' ? 'confirmée' : status === 'cancelled' ? 'annulée' : 'mise à jour'} avec succès`
  })
}

export const updateBookingDates = async (req, res) => {
  const { bookingId } = req.params
  const { arrival, departure, guest_id } = req.body

  if (!arrival || !departure) {
    return res.status(400).json({ error: 'Les dates d\'arrivée et de départ sont requises' })
  }

  if (new Date(arrival) >= new Date(departure)) {
    return res.status(400).json({ error: 'La date de départ doit être après la date d\'arrivée' })
  }

  if (new Date(arrival) < new Date()) {
    return res.status(400).json({ error: 'Impossible de modifier vers une date passée' })
  }

  try {
    const { data: currentBooking, error: fetchError } = await supabase
      .from('bookings')
      .select('offer_id, status, guest_id')
      .eq('booking_id', bookingId)
      .single()

    if (fetchError) {
      return res.status(500).json({ error: fetchError.message })
    }

    if (!currentBooking) {
      return res.status(404).json({ error: 'Réservation non trouvée' })
    }

    const { data: guestOverlap, error: guestOverlapErr } = await supabase
      .from('bookings')
      .select('booking_id')
      .eq('guest_id', guest_id || currentBooking.guest_id)
      .eq('offer_id', currentBooking.offer_id)
      .neq('booking_id', bookingId)
      .in('status', ['pending', 'confirmed'])
      .or(`and(arrival.lte.${departure},departure.gte.${arrival})`)

    if (guestOverlapErr) {
      return res.status(500).json({ error: guestOverlapErr.message })
    }

    if (guestOverlap && guestOverlap.length > 0) {
      return res.status(409).json({
        error: 'Vous avez déjà une réservation pour cette propriété pendant cette période.'
      })
    }

    const { data: conflicts, error: conflictError } = await supabase
      .from('bookings')
      .select('booking_id, arrival, departure')
      .eq('offer_id', currentBooking.offer_id)
      .eq('status', 'confirmed')
      .neq('booking_id', bookingId)
      .or(`and(arrival.lte.${departure},departure.gte.${arrival})`)

    if (conflictError) {
      return res.status(500).json({ error: conflictError.message })
    }

    if (conflicts && conflicts.length > 0) {
      return res.status(409).json({
        error: 'Ces dates entrent en conflit avec une réservation déjà confirmée',
        conflicts: conflicts.map(c => ({
          arrival: c.arrival,
          departure: c.departure
        }))
      })
    }

    const { data, error } = await supabase
      .from('bookings')
      .update({ 
        arrival, 
        departure,
        status: 'pending'
      })
      .eq('booking_id', bookingId)
      .select()

    if (error) {
      return res.status(500).json({ error: error.message })
    }

    res.json({ 
      success: true, 
      booking: data[0],
      message: 'Dates modifiées avec succès. La réservation est en attente de confirmation.'
    })

  } catch (error) {
    console.error('Error updating booking dates:', error)
    res.status(500).json({ error: 'Erreur lors de modification des dates' })
  }
}

export const cancelBooking = async (req, res) => {
  const { id } = req.params

  const { error } = await supabase
    .from('bookings')
    .delete()
    .eq('booking_id', id)

  if (error) return res.status(500).json({ error: error.message })
  
  res.json({ message: 'Booking cancelled successfully' })
}

export const getBookingById = async (req, res) => {
  const { id } = req.params

  const { data, error } = await supabase
    .from('bookings')
    .select(`
      *,
      offers (
        title,
        price_per_night,
        location,
        images
      ),
      guest:guest_id (
        civil_state
      ),
      users!inner (
        full_name,
        email,
        num_tele
      )
    `)
    .eq('booking_id', id)
    .single()

  if (error) return res.status(500).json({ error: error.message })
  if (!data) return res.status(404).json({ error: 'Réservation non trouvée' })
  
  res.json(data)
}

// Don't forget to export getAllBookings if needed
export const getAllBookings = async (req, res) => {
  const { data, error } = await supabase
    .from('bookings')
    .select(`
      *,
      offers!inner (
        offer_id,
        title,
        location,
        price_per_night
      )
    `)

  if (error) return res.status(500).json({ error: error.message })
  res.json(data)
}