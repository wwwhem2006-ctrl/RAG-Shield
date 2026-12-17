import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 180,
    },
    passwordHash: {
      type: String,
      required: true,
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
    },
    preferences: {
      preferredLanguage: {
        type: String,
        enum: ['auto', 'en', 'ta', 'hi', 'te', 'ml', 'kn'],
        default: 'auto',
      },
      allowExternalSourceDiscovery: {
        type: Boolean,
        default: false,
      },
      includeUnverifiedByDefault: {
        type: Boolean,
        default: false,
      },
      includeSuspiciousByDefault: {
        type: Boolean,
        default: false,
      },
      autoClearHistoryOnLogout: {
        type: Boolean,
        default: false,
      },
    },
  },
  {
    timestamps: true,
  }
);

export const User = mongoose.model('User', userSchema);
