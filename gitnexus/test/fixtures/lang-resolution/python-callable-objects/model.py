class Encoder:
    def forward(self, values):
        return values


class Decoder:
    def forward(self, values):
        return values


class Projector:
    def __call__(self, values):
        return values


def build_decoder() -> Decoder:
    return Decoder()


class ToyModel:
    def __init__(self):
        self.encoder = Encoder()
        self.decoder = build_decoder()
        self.projector = Projector()

    def forward(self, values):
        encoded = self.encoder(values)
        decoded = self.decoder(encoded)
        return self.projector(decoded)
