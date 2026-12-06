const { Schema, model } = require('mongoose');

const pointSchema = new Schema(
  {
    type: { type: String, enum: ['Point'], default: 'Point' },
    coordinates: { type: [Number], required: true }, // [lng, lat]
  },
  { _id: false },
);

const userSchema = new Schema(
  {
    phone: { type: String, required: true, unique: true, match: /^[6-9]\d{9}$/ },
    name: { type: String, trim: true, maxlength: 60 },
    role: { type: String, enum: ['farmer', 'buyer', 'admin'], required: true },
    status: { type: String, enum: ['pending', 'verified', 'rejected', 'blocked'], default: 'pending', index: true },
    statusNote: String,
    businessName: { type: String, trim: true, maxlength: 80 },
    village: { type: String, trim: true, maxlength: 60 },
    district: { type: String, trim: true, maxlength: 60 },
    address: { type: String, trim: true, maxlength: 200 },
    location: { type: pointSchema },
    language: { type: String, enum: ['en', 'hi'], default: 'en' },
    ratingSum: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    verifiedAt: Date,
    lastLoginAt: Date,
  },
  { timestamps: true },
);

userSchema.index({ location: '2dsphere' });

userSchema.virtual('ratingAvg').get(function ratingAvg() {
  return this.ratingCount ? Math.round((this.ratingSum / this.ratingCount) * 10) / 10 : null;
});

// Safe public view: no phone, no exact location.
userSchema.methods.toPublic = function toPublic() {
  return {
    _id: this._id,
    name: this.name,
    role: this.role,
    businessName: this.businessName,
    village: this.village,
    district: this.district,
    verified: this.status === 'verified',
    ratingAvg: this.ratingAvg,
    ratingCount: this.ratingCount,
  };
};

// Full view for the account owner.
userSchema.methods.toSelf = function toSelf() {
  return {
    _id: this._id,
    phone: this.phone,
    name: this.name,
    role: this.role,
    status: this.status,
    businessName: this.businessName,
    village: this.village,
    district: this.district,
    address: this.address,
    location: this.location,
    language: this.language,
    ratingAvg: this.ratingAvg,
    ratingCount: this.ratingCount,
    createdAt: this.createdAt,
  };
};

module.exports = model('User', userSchema);
module.exports.pointSchema = pointSchema;
