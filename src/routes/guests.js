// src/routes/guests.js - ADMIN API VERSION
import express from 'express';
import supabase from '../supabase.js';

const router = express.Router();

// ─── POST /api/guests/signup ───────────────────────────────────────────────
router.post('/signup', async (req, res) => {
  const { full_name, email, password, username, num_tele, wilaya, age, civil_state } = req.body;

  console.log('📝 Guest signup request:', { full_name, email, username });

  // ========== VALIDATION ==========
  if (!full_name || !email || !password || !username) {
    return res.status(400).json({ error: 'full_name, email, password and username are required' });
  }

  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  // ========== CHECK EXISTING USER ==========
  const { data: existingEmail } = await supabase
    .from('users')
    .select('user_id')
    .eq('email', email)
    .maybeSingle();

  if (existingEmail) {
    return res.status(409).json({ error: 'Email already registered' });
  }

  const { data: existingUsername } = await supabase
    .from('users')
    .select('user_id')
    .eq('username', username)
    .maybeSingle();

  if (existingUsername) {
    return res.status(409).json({ error: 'Username already taken' });
  }

  // ========== CREATE USER WITH ADMIN API ==========
  try {
    console.log('Creating user with Admin API...');
    
    const { data: authData, error: authError } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        full_name,
        username,
        role: 'guest'
      }
    });

    if (authError) {
      console.error('Admin API error:', authError);
      
      // Try regular signup as fallback
      console.log('Trying regular signup as fallback...');
      const { data: fallbackData, error: fallbackError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: { full_name, username, role: 'guest' }
        }
      });
      
      if (fallbackError) {
        console.error('Fallback error:', fallbackError);
        return res.status(400).json({ error: fallbackError.message });
      }
      
      var userId = fallbackData.user.id;
      var isFallback = true;
    } else {
      var userId = authData.user.id;
      var isFallback = false;
    }

    console.log('✅ User created with ID:', userId);

    // ========== INSERT INTO USERS TABLE ==========
    const { error: userError } = await supabase
      .from('users')
      .insert({
        user_id: userId,
        full_name,
        email,
        password: 'managed_by_supabase_auth',
        username,
        num_tele: num_tele || null,
        wilaya: wilaya || null,
        age: age ? parseInt(age) : null,
      });

    if (userError) {
      console.error('User insert error:', userError);
      return res.status(500).json({ error: userError.message });
    }

    // ========== INSERT INTO GUEST TABLE ==========
    const { error: guestError } = await supabase
      .from('guest')
      .insert({
        guest_id: userId,
        civil_state: civil_state || null
      });

    if (guestError) {
      console.error('Guest insert error:', guestError);
      await supabase.from('users').delete().eq('user_id', userId);
      return res.status(500).json({ error: guestError.message });
    }

    console.log('✅ Guest signup completed!');

    res.status(201).json({
      guest: {
        guest_id: userId,
        user_id: userId,
        full_name,
        email,
        username,
        civil_state: civil_state || null
      }
    });

  } catch (err) {
    console.error('Unexpected error:', err);
    res.status(500).json({ error: 'Internal server error: ' + err.message });
  }
});

// ─── POST /api/guests/login ────────────────────────────────────────────────
router.post('/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const { data: authData, error: authError } = await supabase.auth.signInWithPassword({
      email,
      password
    });

    if (authError) {
      console.error('Login error:', authError);
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const userId = authData.user.id;

    const { data: guest } = await supabase
      .from('guest')
      .select('guest_id, civil_state')
      .eq('guest_id', userId)
      .single();

    if (!guest) {
      return res.status(403).json({ error: 'Not a guest account' });
    }

    const { data: userProfile } = await supabase
      .from('users')
      .select('user_id, full_name, email, username, wilaya, num_tele, age')
      .eq('user_id', userId)
      .single();

    res.json({
      guest: {
        ...userProfile,
        guest_id: userId,
        civil_state: guest.civil_state || null
      },
      session: authData.session
    });

  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

export default router;