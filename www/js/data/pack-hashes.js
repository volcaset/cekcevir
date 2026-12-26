// Model dosyalarının sabit commit numarası ve 16 MB parça özetleri (sha256).
// scripts/models/hash-parts.mjs üretir (GitHub Actions: Paket özetleri). Elle değiştirme.
export const PACK_HASHES = {
 "Xenova/m2m100_418M": {
  "files": {
   "config.json": {
    "size": 908,
    "parts": [
     "1dbdf77ddc7809acd4c54ccf0eab46f840b40174afb1b6f6de8787244e832938"
    ]
   },
   "generation_config.json": {
    "size": 233,
    "parts": [
     "722210dd0bee7bef4e8e7f9a8574d8c56a2dfff723d73f390ce67892740b9009"
    ]
   },
   "tokenizer.json": {
    "size": 7988527,
    "parts": [
     "03d9e111731c2d71f39a2c2a88499743e4c251385d07f0384b4349a23ba54363"
    ]
   },
   "tokenizer_config.json": {
    "size": 1813,
    "parts": [
     "bacfd4b9da25a61e01f17abe660465f616c9a1a3f5e23ab9ad3326c3788f2d9f"
    ]
   },
   "onnx/encoder_model_quantized.onnx": {
    "size": 287856370,
    "parts": [
     "6d2bcc3f6cda4660674c6936ca15a45fd95afe04c6544a7a9267f351655c2ed6",
     "2052e45e313fbeab972745a03fd63d2cebfdbc9162c05ca69e66230aa248e30b",
     "006f984bc9778880dc4714c92166068b7ca392cf88ff4a91f07a3bea40c6c2bd",
     "1c8dc27c15480750849397bc66fbbe566ebd2560b5d7c390c2eba62b2db7196a",
     "c6b5b36a0098a8e49767d2793de73c74ef17371e2b9f147cc1b29bf074f33a91",
     "af8cf689434606a9d15b39983a63151da9b32d362279e0ef0b22a3de7716b746",
     "042fb4f98eb6de9c3d0b7bee150ffb76686c0fe2cb53db966c8b81cb1ea4c48a",
     "7c96376e5b4c70191f5799bdf920501d15c3e2e3c7422b51d8280ef16ae6a7e0",
     "9b641733461392c996b89c8191fe85428e9916f6563b150ad00e178a9f694801",
     "a1f5f01fbfe378da963e6b5d073f074a2a3bd9137388e9dfd6953e9bae7fdfc6",
     "da5eb2417a92221184b0f6beb5b85b96df66c658f1c8c4afeaf8dc8b9937b197",
     "692b0157da5367f0bae937dbc3d9375c9aa4b3c22f6751ac5c7aaa5198ba376b",
     "eb2909312d22e9155920a258eea2d3312a4b8452f0655de7a5a1e59624df33a7",
     "3c5a69b4611c3d9e29ef74c8c3666c31da35b1d92d9bb41f8a320d457ece4588",
     "ae38f343567f218ecf07af69d4d007d0bec1b3708572736092bb78e6e913e418",
     "714aff015db1c5aac93b2429383a26d439e0f00ffede180d242bf6f92602774e",
     "3b85428e816a3c76857db5e493667413d3f1e838e707b13e25f24951befa4f99",
     "e69ffb8c8f25450b211f8cc5c76fd48f1e3383cad2f812cc479170d42bbb6d27"
    ]
   },
   "onnx/decoder_model_merged_quantized.onnx": {
    "size": 344128178,
    "parts": [
     "dadcef32962ce5447f0961018dd2f89b1186ac84cd3c152b9f3bf11d96a1373a",
     "0c8a474a29eb801a3d2e93432f20de567bd9070fbcd628d4bf2b59afda62d51a",
     "784b6c7cdd0dde0fc66eccd824a9523d709a2097c8f643111218b22450988b41",
     "c620512a1482599d0a5e6274b25aec48fd0586aec6bd5bf47923eb0e172bd2fc",
     "df846497c1bc7d6aab695c16905c06194007971f9642b2a647677408774c5ed2",
     "df0dbbdefc9ea60e83787eaaecdb0c97215a8c3b8a6c25a65de02428cce44b74",
     "d8d70eea1b90f49057f3b9dadd6e81c9b376f3e2a407a2aa60b06eee60b7faa5",
     "2f8258e3f0c0b7dde2c04aa8c79cbac865c513e263957bcf4466fe51a673cc23",
     "ce5b092171dbb068d0e721d105d786faff0d4a2f0eea3a662990630938263ae3",
     "db0af7d0b572a10708ac14fe5bce03988ecea07c385f007d2f19baf1103d2985",
     "7aa3104abc75a14abb5a1ca188cce909f1fe590fe805ff9720ad67c0cd7f5dd7",
     "ff743706da5c38e35da18c87cb6c76ae7f67d185f8c77a25633e6ac163c41c06",
     "37d6907650c552e8ac251b8f3cf97248d4437e64ff7ac920062237f4dcb9021d",
     "28267d0fb4e078d3fc49391fd6acddff0c91a0479da6c3e0d15d549b9179568d",
     "5cd1c076b81c4f8778041632525ddeb9997b00e2e1bb9668e4b36a8cae454035",
     "4aa3fde9265539699ff1e603b921c395bbc470d9f590f697fa180171fd5bb1c8",
     "cc99e5b76b0531369d1b278cd7d2090c337b60df880b8519a0c260b0c91495bd",
     "8f0d17577e9d67b19a5b38b7a8f33b489aac08f8752ad2f4ded157722e5b5e26",
     "5d5fbf744038bb0c11142f07a6657738bb24c6ece209151766de35db1b75d637",
     "4f3a1619041a20164f84d3e9fdccfff4121a77111f365833c10a02f734d2f701",
     "2e1b701f311182fa2f49f7199e7572033c893342b09ac37ebc627d17712e13ed"
    ]
   }
  },
  "revision": "9c374f0b7aca709787cea97b047bfbbd1559d177"
 },
 "onnx-community/whisper-small": {
  "files": {
   "preprocessor_config.json": {
    "size": 339,
    "parts": [
     "a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d"
    ]
   },
   "config.json": {
    "size": 2227,
    "parts": [
     "457854d452f17661e197d74aee12b8e74fb75ba30ebfaa7426d0d61ea1e08a18"
    ]
   },
   "generation_config.json": {
    "size": 3893,
    "parts": [
     "f538b28220c6a6d6f1af1458d4141cacb4ef4963df3de98a19490440c412ddf0"
    ]
   },
   "tokenizer.json": {
    "size": 2480466,
    "parts": [
     "27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566"
    ]
   },
   "tokenizer_config.json": {
    "size": 282683,
    "parts": [
     "2a4c4281cf9f51ac6ccc406fdc711a087afe6530f671fa7b80953edc498275ce"
    ]
   },
   "onnx/encoder_model_quantized.onnx": {
    "size": 92326160,
    "parts": [
     "f3fd821eb0481a99cea0cf2b5f427905a2a88362966353d96a4eeaf8a5047142",
     "a74f12ecce80dbb2c9dce6f7ddd447e5427f96683cf2b1658d8cd583f3827b15",
     "69e0fedee4d97f614c77e122032009f240fe3bf7f521c0601f625438ed547f6f",
     "4d7894e7e4a44f5b1fc4229bd820eedc3f7369c1656ec7a5233993020bdb1333",
     "f879b2b4115da91ca18eb688e06082450b0f61e1849e6dff5243ffabfe3bc03c",
     "c5193431de195a54a051a2bf80b88eefcedc93b6dd966eebc460663a742858f1"
    ]
   },
   "onnx/decoder_model_merged_quantized.onnx": {
    "size": 156750845,
    "parts": [
     "d1208033e1362f0baf0a192fde7cf104fb7482205a046201d021d1d80cf06cc3",
     "2950a2bb128e4c0db5fc1736050bca8a2314a3c43a88da11814d8e33f78795c2",
     "9cd7127a0a433be0997dec1f02c859f9f2874b62be9dc579717ac009883aa2d1",
     "5cd03eb0d6608e7c448f819504486acf4150c070490f781dd191e1252cb79ca1",
     "cc344164d62fb485ea9b15d23f5e60dce53db7b477345e0b4a8aefcff13e7d0b",
     "421a30484e4c61f8b5555d8e1dbfe2afde1e876ccd8f5f12dbd1b401dc4d9e9d",
     "07d6813176ceaee7f34ff896682ac03676a3ce89ce590a015a505f4d66eea287",
     "2c5cb6a8517e283e6d34623d13a40a8462dc843c9b8ed57067b57b62e7420416",
     "329aa40c64c9e7fb25d604e144faf9ec0407d952b56f03b20025b1680150d852",
     "3cae89fbcc131cdaa2575bf41e4b92fc0866e9196dcf8efd9a737bad95abeb80"
    ]
   }
  },
  "revision": "36050c46d777d46dc4b5f43f6d90574fc38f8732"
 },
 "onnx-community/whisper-base": {
  "files": {
   "preprocessor_config.json": {
    "size": 339,
    "parts": [
     "a6a76d28c93edb273669eb9e0b0636a2bddbb1272c3261e47b7ca6dfdbac1b8d"
    ]
   },
   "config.json": {
    "size": 2243,
    "parts": [
     "f4d0608f7d918166da7edb3e188de5ef1bfe70d9802e785d271fd88111e9cf4b"
    ]
   },
   "generation_config.json": {
    "size": 3832,
    "parts": [
     "61070cf8de25b1e9256e8e102ded49d8d24a8369ed36ef84fdf21549e68125a0"
    ]
   },
   "tokenizer.json": {
    "size": 2480466,
    "parts": [
     "27fc476bfe7f17299480be2273fc0608e4d5a99aba2ab5dec5374b4482d1a566"
    ]
   },
   "tokenizer_config.json": {
    "size": 282682,
    "parts": [
     "2e036e4dbacfdeb7242c7d4ec4149f4a16e86026048f94d1637e3a8ee9c6a573"
    ]
   },
   "onnx/encoder_model_quantized.onnx": {
    "size": 23201314,
    "parts": [
     "0a33f66fae6ee55c6d8835457490483e7fffa053fc07c668275272dc472d0fb9",
     "467d664631f7d5abe30b7ab1c7f42c9e72689645dba255152f3a744fff4a203e"
    ]
   },
   "onnx/decoder_model_merged_quantized.onnx": {
    "size": 53693315,
    "parts": [
     "b97116eaebbc573445203a0025f01224aa1d0570dfd5008edc0e050d3dd981df",
     "ada962b37aafc6b2b3c6ce56f376c71bcbd7d7e8ed5fcf07794c2d0cf8d436ca",
     "47c3003bf6d4a3700d85aadf6d3ad7b04c67448937f1fcde3e9ea9be982d97da",
     "1a342f344e46345e147f49a98777580f53d1ec6c2963153c127f398a469b7bde"
    ]
   }
  },
  "revision": "27a07b4b52b3a4c5886134bb4320e93e1a4bbc7c"
 },
 "cekcevir/opus-mt-tr-ar": {
  "files": {
   "config.json": {
    "size": 1384,
    "parts": [
     "5e12236b55b3ad56ec24c2c6409bb73e7b5868c647fc4b2a15235ecc5f441c8c"
    ]
   },
   "generation_config.json": {
    "size": 288,
    "parts": [
     "d459ff4f2077630b11a582dab718dbed62937b6fcf2411d613ac32740af26bc9"
    ]
   },
   "tokenizer.json": {
    "size": 6910917,
    "parts": [
     "28b69d63e09e7fae94aa06641671bfba5ae17561769c7481fe0890677729ede0"
    ]
   },
   "tokenizer_config.json": {
    "size": 818,
    "parts": [
     "fd6aca3800fe632b946bd242adeabdb38188c5120b3b4527b069639fbb408362"
    ]
   },
   "onnx/encoder_model_quantized.onnx": {
    "size": 52009798,
    "parts": [
     "0e1679bcf52719b770bd8f2c3a71ecf2be48863b11e60d1ed1555dedf4c1b55f",
     "dde17cee1ec47d24ca038d2d66037b25f9c49ef9776e0e5364dc5b189ddd5525",
     "f5713b50097311a7befeb7f5c83cf9b64e2d38cfc7511c506708c1bf0030cc51",
     "286ac1d1a6a936546a8785234547de63dfbaa93cfbb8904cdffe76e506a1b784"
    ]
   },
   "onnx/decoder_model_merged_quantized.onnx": {
    "size": 59296338,
    "parts": [
     "62a0ec6ff9b967810ae3d0ab25c004eaf990376889f5ef0eb619ae1549c6273f",
     "188a0490c32c6ad1ee6360fda688c8f00b25f5d913dc53b6176ddd7ee1a2380c",
     "48eb11bd74999b3a96b50d4ea8226f24b539477781a9d981e2b86e2048b3cfe2",
     "c2f5d55bb1ca5f4108ab9dc80a6a413e9b18607f0a40a59ed18e9fb3240a26e8"
    ]
   }
  }
 },
 "cekcevir/opus-mt-ar-tr": {
  "files": {
   "config.json": {
    "size": 1384,
    "parts": [
     "6aa6339b6e8416bbbb7a052ee1b2d6d49def17dfa4c1012211b1bdfc62ec383c"
    ]
   },
   "generation_config.json": {
    "size": 288,
    "parts": [
     "2806f2bc031112c06ad24a49015b2881eceb8173d308ca353eb948c8571b6567"
    ]
   },
   "tokenizer.json": {
    "size": 6905756,
    "parts": [
     "1bec4ecaeba10962b34635b10c32572603f04d9f357d7f53ffcc14877002e1e3"
    ]
   },
   "tokenizer_config.json": {
    "size": 818,
    "parts": [
     "d8e65a5abfb2f34c383d4d6b6145f667293db7c1c2c8305cb0175864f0f3735d"
    ]
   },
   "onnx/encoder_model_quantized.onnx": {
    "size": 51989830,
    "parts": [
     "3a1f065cc9b83637793113d50542535a6f93d046fbe12243221637754c5e1c25",
     "66673a14cc0b83c2c16e0757d3d416cc74793f159949537a1258a4426c30a2e4",
     "cf27c3a84c261c33759207935c1b5e9c0f44d54daa3482f4b92e7a2b27b46d3d",
     "4d22619b648e24c6c570da42d0e3e100de5b81fcd7e342a421cedaea30eecca7"
    ]
   },
   "onnx/decoder_model_merged_quantized.onnx": {
    "size": 59276214,
    "parts": [
     "1137927a6f0a5e6e9147d9cb24f5f9d2634d111315f1d529d71c42bee6f9a74d",
     "7b4c8bff0676a9fe14c906be079cb136b47aaa3fc04e63350e8357f1c1f80317",
     "c5d8d7872ddb08334c7f997e28bb2957ea7bfe2bac7199cbacd84c1249556b25",
     "a3dd112d3dc1420eb18c455b97ffb20d4bfbc66de0f239310af685d514252976"
    ]
   }
  }
 }
};
