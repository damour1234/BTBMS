const jwt = require('jsonwebtoken');

const secret = () => process.env.JWT_SECRET || 'dev-secret-change-me';

function protect(store) {
  return async (req, res, next) => {
    try {
      const header = req.headers.authorization || '';
      const token = header.startsWith('Bearer ') ? header.slice(7) : null;
      if (!token) return res.status(401).json({ success: false, message: 'Not authorized. Please log in.' });
      const decoded = jwt.verify(token, secret());
      const user = await store.get('users', decoded.id);
      if (!user) return res.status(401).json({ success: false, message: 'User no longer exists.' });
      req.user = { id: user.id, email: user.email, role: user.role, fullName: user.fullName };
      next();
    } catch (err) {
      return res.status(401).json({ success: false, message: 'Session expired or invalid. Please log in again.' });
    }
  };
}

const restrictTo = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return res.status(403).json({ success: false, message: 'You do not have permission to perform this action.' });
  }
  next();
};

module.exports = { protect, restrictTo };
