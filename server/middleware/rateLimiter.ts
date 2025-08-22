import { Request, Response, NextFunction } from 'express';

const requestCounts = new Map<string, { count: number; resetTime: number }>();

export const rateLimiter = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const windowMs = parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'); // 15 minutes
  const maxRequests = parseInt(process.env.RATE_LIMIT_MAX_REQUESTS || '100');
  
  const ip = req.ip || req.connection.remoteAddress || 'unknown';
  const now = Date.now();
  
  const clientData = requestCounts.get(ip);
  
  if (!clientData || now > clientData.resetTime) {
    // First request or window has expired
    requestCounts.set(ip, {
      count: 1,
      resetTime: now + windowMs,
    });
    return next();
  }
  
  if (clientData.count >= maxRequests) {
    return res.status(429).json({
      error: 'Too many requests, please try again later',
      resetTime: new Date(clientData.resetTime).toISOString(),
    });
  }
  
  clientData.count++;
  next();
};
