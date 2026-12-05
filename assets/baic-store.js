(function (global) {
  'use strict';

  var SUPABASE_URL = 'https://xeyxjyfaafontcudxebo.supabase.co';
  var SUPABASE_KEY = 'sb_publishable_bKWeA0FzZ_b1ZkaI2XCtVQ_Lr2xWb6P';

  var AUTH_KEYS = {
    auth: 'baic_admin_auth_v1',
    creds: 'baic_admin_creds_v1'
  };

  // Clear legacy local catalog/promo/seller storage so Supabase is the single source of truth
  try {
    localStorage.removeItem('baic_catalog_products_v1');
    localStorage.removeItem('baic_catalog_promos_v1');
    localStorage.removeItem('baic_seller_settings_v1');
  } catch (e) {}

  var DEFAULT_SELLER = {
    name: 'Seller Resmi BAIC',
    photo: './assets/sales-baic-bali.svg',
    whatsapp: '6285711118543',
    phoneDisplay: '+62 857-1111-8543',
    dealer: 'BAIC JHL Auto Gading Serpong'
  };

  // In-memory state populated directly from Supabase
  var state = {
    loaded: false,
    products: {},
    promos: [],
    seller: Object.assign({}, DEFAULT_SELLER)
  };

  function sbHeaders() {
    return {
      'apikey': SUPABASE_KEY,
      'Authorization': 'Bearer ' + SUPABASE_KEY,
      'Content-Type': 'application/json'
    };
  }

  function sbGet(path) {
    return fetch(SUPABASE_URL + '/rest/v1/' + path, {
      method: 'GET',
      headers: sbHeaders(),
      cache: 'no-store'
    }).then(function (res) {
      if (!res.ok) throw new Error('Supabase GET ' + res.status);
      return res.json();
    });
  }

  function sbRpc(fnName, payload) {
    return fetch(SUPABASE_URL + '/rest/v1/rpc/' + fnName, {
      method: 'POST',
      headers: sbHeaders(),
      body: JSON.stringify(payload)
    }).then(function (res) {
      if (!res.ok) {
        return res.text().then(function (txt) {
          throw new Error(txt || ('Supabase RPC ' + res.status));
        });
      }
      return true;
    });
  }

  function mapProductRow(row) {
    return {
      slug: row.slug,
      name: row.name,
      series: row.series || 'BAIC Series',
      priceOld: row.price_old || '',
      priceNew: row.price_new || '',
      desc: row.description || '',
      cardDesc: row.card_desc || '',
      specs: Array.isArray(row.specs) ? row.specs : [],
      image: row.image || './assets/promo-1.jpg',
      cardImage: row.card_image || row.image || './assets/baic-poster-bj40.jpg',
      descImages: Array.isArray(row.desc_images) ? row.desc_images : [],
      specImages: Array.isArray(row.spec_images) ? row.spec_images : [],
      createdAt: row.created_at || '',
      updatedAt: row.updated_at || ''
    };
  }

  function loadFromSupabase() {
    return Promise.all([
      sbGet('baic_products?select=*&order=sort_order.asc,created_at.asc'),
      sbGet('baic_promos?select=*&order=sort_order.asc,created_at.asc'),
      sbGet('baic_seller_settings?select=*&id=eq.1')
    ]).then(function (results) {
      var prodRows = results[0] || [];
      var promoRows = results[1] || [];
      var sellerRows = results[2] || [];

      var prodMap = {};
      prodRows.forEach(function (r) {
        prodMap[r.slug] = mapProductRow(r);
      });
      state.products = prodMap;

      state.promos = (promoRows || []).map(function (r) {
        return {
          id: r.id,
          title: r.title,
          image: r.image,
          placement: r.placement || 'both'
        };
      });

      if (sellerRows.length > 0) {
        var s = sellerRows[0];
        state.seller = {
          name: s.name || DEFAULT_SELLER.name,
          photo: s.photo || DEFAULT_SELLER.photo,
          whatsapp: s.whatsapp || DEFAULT_SELLER.whatsapp,
          phoneDisplay: s.phone_display || DEFAULT_SELLER.phoneDisplay,
          dealer: s.dealer || DEFAULT_SELLER.dealer
        };
      }

      state.loaded = true;
      return {
        products: state.products,
        promos: state.promos,
        seller: state.seller
      };
    });
  }

  function syncFromRemote(cb) {
    return loadFromSupabase()
      .then(function (data) {
        if (typeof cb === 'function') cb(null, data);
        return data;
      })
      .catch(function (err) {
        if (typeof cb === 'function') cb(err, null);
        throw err;
      });
  }

  function getCreds() {
    try {
      var raw = sessionStorage.getItem(AUTH_KEYS.creds) || localStorage.getItem(AUTH_KEYS.creds);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && parsed.u && parsed.p) return parsed;
      }
    } catch (e) {}
    return isAdminLoggedIn() ? { u: 'media', p: 'media' } : { u: '', p: '' };
  }

  function saveProductRemote(product) {
    var creds = getCreds();
    return sbRpc('baic_admin_upsert_product', {
      p_username: creds.u,
      p_password: creds.p,
      p_slug: product.slug,
      p_name: product.name,
      p_series: product.series || 'BAIC Series',
      p_price_old: product.priceOld || '',
      p_price_new: product.priceNew || '',
      p_description: product.desc || '',
      p_card_desc: product.cardDesc || '',
      p_specs: product.specs || [],
      p_image: product.image || './assets/promo-1.jpg',
      p_card_image: product.cardImage || product.image || './assets/baic-poster-bj40.jpg',
      p_desc_images: product.descImages || [],
      p_spec_images: product.specImages || []
    }).then(function () {
      return loadFromSupabase();
    }).then(function () {
      return { ok: true };
    }).catch(function (err) {
      return { ok: false, error: 'Gagal simpan ke Supabase: ' + err.message };
    });
  }

  function deleteProductRemote(slug) {
    var creds = getCreds();
    return sbRpc('baic_admin_delete_product', {
      p_username: creds.u,
      p_password: creds.p,
      p_slug: slug
    }).then(function () {
      return loadFromSupabase();
    }).then(function () {
      return { ok: true };
    }).catch(function (err) {
      return { ok: false, error: 'Gagal hapus di Supabase: ' + err.message };
    });
  }

  function addPromoRemote(promo) {
    var creds = getCreds();
    return sbRpc('baic_admin_add_promo', {
      p_username: creds.u,
      p_password: creds.p,
      p_id: promo.id,
      p_title: promo.title,
      p_image: promo.image,
      p_placement: promo.placement || 'both'
    }).then(function () {
      return loadFromSupabase();
    }).then(function () {
      return { ok: true };
    }).catch(function (err) {
      return { ok: false, error: 'Gagal simpan promo ke Supabase: ' + err.message };
    });
  }

  function deletePromoRemote(id) {
    var creds = getCreds();
    return sbRpc('baic_admin_delete_promo', {
      p_username: creds.u,
      p_password: creds.p,
      p_id: id
    }).then(function () {
      return loadFromSupabase();
    }).then(function () {
      return { ok: true };
    }).catch(function (err) {
      return { ok: false, error: 'Gagal hapus promo di Supabase: ' + err.message };
    });
  }

  function saveSellerRemote(seller) {
    var creds = getCreds();
    return sbRpc('baic_admin_save_seller', {
      p_username: creds.u,
      p_password: creds.p,
      p_name: seller.name,
      p_photo: seller.photo,
      p_whatsapp: seller.whatsapp,
      p_phone_display: seller.phoneDisplay,
      p_dealer: seller.dealer
    }).then(function () {
      return loadFromSupabase();
    }).then(function () {
      return { ok: true };
    }).catch(function (err) {
      return { ok: false, error: 'Gagal simpan sales ke Supabase: ' + err.message };
    });
  }

  function resetAllRemote() {
    var creds = getCreds();
    return sbRpc('baic_admin_reset_all', {
      p_username: creds.u,
      p_password: creds.p
    }).then(function () {
      return loadFromSupabase();
    }).then(function () {
      return { ok: true };
    }).catch(function (err) {
      return { ok: false, error: 'Gagal reset Supabase: ' + err.message };
    });
  }

  function getProducts() {
    return state.products;
  }

  function getPromos() {
    return state.promos;
  }

  function getSeller() {
    return state.seller;
  }

  function slugify(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || ('model-' + Date.now());
  }

  function normalizeWa(raw) {
    var digits = String(raw || '').replace(/\D/g, '');
    if (!digits) return DEFAULT_SELLER.whatsapp;
    if (digits.indexOf('0') === 0) {
      digits = '62' + digits.slice(1);
    }
    return digits;
  }

  function buildWaUrl(message, sellerObj) {
    var s = sellerObj || getSeller();
    var wa = normalizeWa(s.whatsapp);
    return 'https://wa.me/' + wa + '?text=' + encodeURIComponent(message || ('Halo ' + s.name + ' (' + s.dealer + '), saya ingin info promo unit BAIC'));
  }

  function buildTelUrl(sellerObj) {
    var s = sellerObj || getSeller();
    var wa = normalizeWa(s.whatsapp);
    return 'tel:+' + wa;
  }

  function compressImageFile(file, maxWidth, quality, cb) {
    if (!file) return cb('File tidak ditemukan', null);
    var reader = new FileReader();
    reader.onerror = function () {
      cb('Gagal membaca file gambar', null);
    };
    reader.onload = function (ev) {
      var img = new Image();
      img.onerror = function () {
        cb('Format gambar tidak didukung', null);
      };
      img.onload = function () {
        var targetW = img.width;
        var targetH = img.height;
        var maxW = maxWidth || 1000;
        if (targetW > maxW) {
          targetH = Math.round((targetH * maxW) / targetW);
          targetW = maxW;
        }
        var canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        var ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, targetW, targetH);
        var outType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        var dataUrl = outType === 'image/png' && targetW * targetH < 450000
          ? canvas.toDataURL('image/png')
          : canvas.toDataURL('image/jpeg', quality || 0.78);
        cb(null, dataUrl);
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  function isAdminLoggedIn() {
    try {
      return sessionStorage.getItem(AUTH_KEYS.auth) === 'true' || localStorage.getItem(AUTH_KEYS.auth) === 'true';
    } catch (e) {
      return false;
    }
  }

  function loginAdmin(username, password) {
    var u = String(username || '').trim();
    var p = String(password || '');
    if (u === 'media' && p === 'media') {
      try {
        sessionStorage.setItem(AUTH_KEYS.auth, 'true');
        localStorage.setItem(AUTH_KEYS.auth, 'true');
        sessionStorage.setItem(AUTH_KEYS.creds, JSON.stringify({ u: u, p: p }));
        localStorage.setItem(AUTH_KEYS.creds, JSON.stringify({ u: u, p: p }));
      } catch (e) {}
      return true;
    }
    return false;
  }

  function logoutAdmin() {
    try {
      sessionStorage.removeItem(AUTH_KEYS.auth);
      localStorage.removeItem(AUTH_KEYS.auth);
      sessionStorage.removeItem(AUTH_KEYS.creds);
      localStorage.removeItem(AUTH_KEYS.creds);
    } catch (e) {}
  }

  global.BAICStore = {
    SUPABASE_URL: SUPABASE_URL,
    getProducts: getProducts,
    getPromos: getPromos,
    getSeller: getSeller,
    loadFromSupabase: loadFromSupabase,
    syncFromRemote: syncFromRemote,
    saveProductRemote: saveProductRemote,
    deleteProductRemote: deleteProductRemote,
    addPromoRemote: addPromoRemote,
    deletePromoRemote: deletePromoRemote,
    saveSellerRemote: saveSellerRemote,
    resetAllRemote: resetAllRemote,
    slugify: slugify,
    normalizeWa: normalizeWa,
    buildWaUrl: buildWaUrl,
    buildTelUrl: buildTelUrl,
    compressImageFile: compressImageFile,
    isAdminLoggedIn: isAdminLoggedIn,
    loginAdmin: loginAdmin,
    logoutAdmin: logoutAdmin
  };
})(window);
