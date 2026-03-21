from model import ToyModel


def train_step(values):
    model = ToyModel()
    return model(values)


def run_step(model: ToyModel, values):
    return model(values)
