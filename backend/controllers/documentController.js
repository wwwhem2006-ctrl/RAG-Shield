import mongoose from 'mongoose';
import { DocumentModel } from '../models/Document.js';
import { getGeminiConfig } from '../config/gemini.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { extractDocumentContent } from '../rag/documentLoader.js';
import { splitIntoChunks } from '../rag/textSplitter.js';
import { generateEmbeddingsBatch } from '../rag/embeddings.js';
import { deleteDocumentChunks, storeDocumentChunks } from '../rag/vectorStore.js';

export const uploadDocument = async (req, res, next) => {
  let createdDoc = null;

  try {
    if (!req.file) {
      throw new AppError('No file provided. Upload a .pdf or .txt file using field "file".', 400);
    }

    const { embeddingModel, embeddingDimension } = getGeminiConfig();
    const extracted = await extractDocumentContent({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
    });

    const chunks = splitIntoChunks(extracted.pages);
    if (chunks.length === 0) {
      throw new AppError('Document produced zero text chunks after splitting.', 400);
    }

    createdDoc = await DocumentModel.create({
      filename: `${Date.now()}-${req.file.originalname.replace(/\s+/g, '_')}`,
      originalName: req.file.originalname,
      fileType: extracted.fileType,
      mimeType: req.file.mimetype,
      fileSize: req.file.size,
      pageCount: extracted.pageCount,
      chunkCount: 0,
      embeddingDimension,
      embeddingModel,
      status: 'processing',
      previewText: extracted.text.slice(0, 1500),
      extractedText: extracted.text.slice(0, 120000),
      metadata: extracted.metadata,
    });

    const embeddings = await generateEmbeddingsBatch(
      chunks.map((c) => c.content),
      'RETRIEVAL_DOCUMENT'
    );

    const storedCount = await storeDocumentChunks({
      documentId: createdDoc._id,
      documentName: createdDoc.originalName,
      chunks,
      embeddings,
      embeddingModel,
      embeddingDimension,
    });

    createdDoc.chunkCount = storedCount;
    createdDoc.status = 'indexed';
    await createdDoc.save();

    const docResponse = createdDoc.toObject();
    delete docResponse.extractedText;

    return res.status(201).json({
      success: true,
      message: `Document "${createdDoc.originalName}" processed and indexed (${storedCount} chunks).`,
      document: docResponse,
    });
  } catch (error) {
    if (createdDoc?._id) {
      await deleteDocumentChunks(createdDoc._id).catch(() => {});
      await DocumentModel.findByIdAndUpdate(createdDoc._id, {
        status: 'failed',
        errorMessage: error.message,
      }).catch(() => {});
    }
    return next(error);
  }
};

export const listDocuments = async (_req, res, next) => {
  try {
    const documents = await DocumentModel.find()
      .sort({ createdAt: -1 })
      .select('-extractedText')
      .lean();

    return res.status(200).json({
      success: true,
      documents,
    });
  } catch (error) {
    return next(error);
  }
};

export const getDocumentById = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid document ID.', 400);
    }

    const document = await DocumentModel.findById(id).lean();
    if (!document) {
      throw new AppError('Document not found.', 404);
    }

    return res.status(200).json({
      success: true,
      document,
    });
  } catch (error) {
    return next(error);
  }
};

export const deleteDocument = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid document ID.', 400);
    }

    const document = await DocumentModel.findById(id);
    if (!document) {
      throw new AppError('Document not found.', 404);
    }

    const deletedChunksCount = await deleteDocumentChunks(document._id);
    await DocumentModel.deleteOne({ _id: document._id });

    return res.status(200).json({
      success: true,
      message: `Deleted "${document.originalName}" and ${deletedChunksCount} associated chunks.`,
      deletedDocumentId: String(document._id),
      deletedChunksCount,
    });
  } catch (error) {
    return next(error);
  }
};
