// What typing out recordings needs, downloaded once, when you say so (speech.js); nothing of it is in this repository.
// Tests: NOTESMITH_SPEECH_FILES='{"url":…,"sum":…,"size":…}', NOTESMITH_VOICE_FILES='[{"url":…,"sum":…,"size":…,"as":…}]'.
const GH = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/', env = process.env;

/** What's said: NVIDIA's Parakeet TDT 0.6b v3 (CC-BY-4.0), as sherpa-onnx has it. */
const FILES = env.NOTESMITH_SPEECH_FILES ? JSON.parse(env.NOTESMITH_SPEECH_FILES) : {
  url: GH + 'asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v3-int8.tar.bz2',
  sum: '45894326b0394a80b928be7f80dad937e94275acd0ebbd8de356c95f4d539f9d', size: 488140948, room: 1.3e9,
};
/** Who says it: pyannote's segmentation 3.0 (MIT), and WeSpeaker's CAM++ (CC-BY-4.0). `take`: the one file of a .tar.bz2. */
const VOICES = env.NOTESMITH_VOICE_FILES ? JSON.parse(env.NOTESMITH_VOICE_FILES) : env.NOTESMITH_SPEECH_FILES ? [] : [
  { url: GH + 'speaker-segmentation-models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2', sum: '24615ee884c897d9d2ba09bb4d30da6bb1b15e685065962db5b02e76e4996488', size: 6958444, take: 'model.int8.onnx', as: 'turns.onnx' },
  { url: GH + 'speaker-recongition-models/wespeaker_en_voxceleb_CAM++.onnx', sum: '00eddc01af58afef93d870df1138e41711619b4b7c1c505b48106ee003daa833', size: 29281675, as: 'voices.onnx' },
];

module.exports = { FILES, VOICES, GH };
